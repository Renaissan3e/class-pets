/**
 * 稳定序列化 + SHA-256（Web Crypto；Node 20+ 使用 globalThis.crypto）。
 *  - canonicalStringify：对象键排序、省略 undefined 对象属性、数组内 undefined → null；
 *  - sha256Hex：SHA-256 十六进制小写；
 *  - snapshotHash / hashPayload：供同步状态机与导入 sourceHash 使用。
 */
import type { Snapshot } from './types';

/** 稳定序列化：同一逻辑 JSON 值恒得同一字符串（对象键按 UTF-16 码元排序） */
export function canonicalStringify(value: unknown): string {
  if (value === null) return 'null';
  const kind = typeof value;
  if (kind === 'number') {
    const num = value as number;
    if (!Number.isFinite(num)) throw new Error('canonicalStringify: 不支持非有限数值（NaN/Infinity）');
    return JSON.stringify(Object.is(num, -0) ? 0 : num);
  }
  if (kind === 'boolean' || kind === 'string') return JSON.stringify(value);
  if (kind === 'undefined') return 'null';
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalStringify(item))).join(',')}]`;
  }
  if (kind === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalStringify(record[key])}`).join(',')}}`;
  }
  throw new Error(`canonicalStringify: 不支持的类型 ${kind}`);
}

/** SHA-256 → 64 位小写 hex 字符串 */
export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('当前环境不支持 Web Crypto（crypto.subtle），无法计算 SHA-256');
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  const digest = await subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (const byte of view) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/** 任意可 JSON 化载荷的稳定哈希（例：导入 sourceHash 的 canonical payload） */
export async function hashPayload(payload: unknown): Promise<string> {
  return sha256Hex(canonicalStringify(payload));
}

/** 快照稳定哈希（与对象键顺序无关；undefined 属性被忽略） */
export async function snapshotHash(snapshot: Snapshot): Promise<string> {
  return hashPayload(snapshot);
}

/** 取字节数据哈希的前 16 位 hex（图片哈希约定：SHA-256 前 16 位） */
export async function shortHashHex(input: string | Uint8Array, length = 16): Promise<string> {
  const full = await sha256Hex(input);
  return full.slice(0, length);
}
