/**
 * WPS DISPIMG / cellimages 解析：
 *   xl/cellimages.xml（cNvPr@name = ID_…，a:blip@r:embed = rIdN）
 *     → xl/_rels/cellimages.xml.rels（rIdN → media/imageK.png）
 *     → xl/media/* 字节 → SHA-256 前 16 位 hex + dataURL。
 * 兼容 cellimages.xml 大小写、关系类型为 WPS 自定义 cellImage；缺失时返回空 Map。
 */
import type JSZip from 'jszip';
import { shortHashHex } from '@class-pets/core';
import { descendantElements, getAttr, parseXml } from './xml';
import type { ParsedImageRef } from './types';

/** 解析 zip 包内相对路径（baseDir 为引用文件所在目录） */
export function resolveZipPath(baseDir: string, target: string): string {
  const t = target.replace(/\\/g, '/');
  if (t.startsWith('/')) return t.replace(/^\/+/, '');
  const parts = (baseDir === '' ? [] : baseDir.split('/')).concat(t.split('/'));
  const out: string[] = [];
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

export function dirnameOf(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx < 0 ? '' : path.slice(0, idx);
}

export function basenameOf(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx < 0 ? path : path.slice(idx + 1);
}

export function mimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'application/octet-stream';
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    binary += String.fromCharCode(...sub);
  }
  const g = globalThis as typeof globalThis & { btoa?: (data: string) => string; Buffer?: { from(data: Uint8Array): { toString(enc: string): string } } };
  if (typeof g.btoa === 'function') return g.btoa(binary);
  if (g.Buffer) return g.Buffer.from(bytes).toString('base64');
  return binary;
}

/** 从 DISPIMG 公式/缓存字符串中提取图片 ID（不含引号） */
export function extractDispimgId(text: string): string | null {
  const m = /DISPIMG\s*\(\s*"([^"]+)"/i.exec(text) ?? /DISPIMG\s*\(\s*&quot;([^&]+)&quot;/i.exec(text);
  return m ? (m[1] ?? null) : null;
}

/** 读取 cellimages.xml + rels + media；返回 ID → ParsedImageRef */
export async function parseCellImages(
  zip: JSZip,
  partNames: ReadonlySet<string>,
  workbookRelsXml: string | null,
): Promise<Map<string, ParsedImageRef>> {
  const result = new Map<string, ParsedImageRef>();
  let cellImagesPart: string | null = null;
  if (workbookRelsXml) {
    const doc = parseXml(workbookRelsXml);
    for (const rel of descendantElements(doc, 'Relationship')) {
      const type = (getAttr(rel, 'Type') ?? '').toLowerCase();
      const target = getAttr(rel, 'Target') ?? '';
      if (type.includes('cellimage') && target !== '') {
        cellImagesPart = resolveZipPath('xl', target);
        break;
      }
    }
  }
  if (cellImagesPart === null) {
    if (partNames.has('xl/cellimages.xml')) cellImagesPart = 'xl/cellimages.xml';
    else if (partNames.has('xl/cellImages.xml')) cellImagesPart = 'xl/cellImages.xml';
  }
  if (cellImagesPart === null) return result;
  const ciFile = zip.file(cellImagesPart);
  if (!ciFile) return result;
  const ciDir = dirnameOf(cellImagesPart);
  const ciXml = await ciFile.async('string');
  let ciDoc: Document;
  try {
    ciDoc = parseXml(ciXml);
  } catch {
    return result;
  }

  // rels：xl/_rels/cellimages.xml.rels
  const relsPart = `${ciDir === '' ? '' : `${ciDir}/`}_rels/${basenameOf(cellImagesPart)}.rels`;
  const relMap = new Map<string, string>();
  const relsFile = zip.file(relsPart);
  if (relsFile) {
    try {
      const relsDoc = parseXml(await relsFile.async('string'));
      for (const rel of descendantElements(relsDoc, 'Relationship')) {
        const id = getAttr(rel, 'Id');
        const target = getAttr(rel, 'Target');
        if (id && target) relMap.set(id, target);
      }
    } catch {
      // 坏 rels：后续按未解析图片处理
    }
  }

  for (const pic of descendantElements(ciDoc, 'cellImage')) {
    const cNvPr = descendantElements(pic, 'cNvPr')[0] ?? null;
    const blip = descendantElements(pic, 'blip')[0] ?? null;
    const rawName = cNvPr ? getAttr(cNvPr, 'name') ?? '' : '';
    const idMatch = /ID_[A-Za-z0-9]+/.exec(rawName);
    const id = idMatch ? idMatch[0] : rawName.trim();
    if (id === '') continue;
    const embed = blip ? getAttr(blip, 'embed') : null;
    const target = embed ? relMap.get(embed) ?? null : null;
    let ref: ParsedImageRef = { id, hash: null, dataURL: null, mime: null, resolved: false };
    if (target !== null) {
      const mediaPath = resolveZipPath(ciDir, target);
      const mediaFile = zip.file(mediaPath);
      if (mediaFile) {
        try {
          const bytes = await mediaFile.async('uint8array');
          const mime = mimeFromPath(mediaPath);
          const hash = await shortHashHex(bytes, 16);
          ref = {
            id,
            hash,
            dataURL: `data:${mime};base64,${bytesToBase64(bytes)}`,
            mime,
            resolved: true,
          };
        } catch {
          // 保持 resolved=false
        }
      }
    }
    result.set(id, ref);
  }
  return result;
}
