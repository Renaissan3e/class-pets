/**
 * 课堂大屏 PIN 约定（与设置页 D3 对齐）：
 *   pinHash = await sha256Hex(`${pinSalt}:${pin}`)
 *   - pinSalt：随机 hex 字符串（本文件用 16 字节 → 32 位小写 hex）；
 *   - pin：4–6 位纯数字；
 *   - pinHash：64 位小写 hex（core/sha256Hex 输出）。
 *
 * 设置页保存 PIN 时请使用 `createPinCredential(pin)`，把返回的 pinSalt / pinHash 一起写入
 * `settings.board`（core 的 settings.update 命令会校验两者必须同时设置或同时清空）。
 */
import { sha256Hex } from '@class-pets/core';

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;
export const PIN_PATTERN = /^\d{4,6}$/;

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/** 生成随机盐：16 字节 → 32 位小写 hex */
export function generatePinSalt(): string {
  const bytes = new Uint8Array(16);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(bytes);
}

/** 统一的 PIN 哈希算法：sha256Hex(`${pinSalt}:${pin}`) */
export function computePinHash(pin: string, pinSalt: string): Promise<string> {
  return sha256Hex(`${pinSalt}:${pin}`);
}

/** 新建 / 修改 PIN 时生成可直接写入 settings.board 的 { pinSalt, pinHash } */
export async function createPinCredential(
  pin: string,
  salt: string = generatePinSalt(),
): Promise<{ pinSalt: string; pinHash: string }> {
  if (!PIN_PATTERN.test(pin)) throw new Error('PIN 须为 4–6 位数字');
  if (salt === '') throw new Error('PIN 盐值不能为空');
  const pinHash = await computePinHash(pin, salt);
  return { pinSalt: salt, pinHash };
}

/** 校验 PIN：格式不符或哈希不一致均返回 false（不做任何额外算法回退） */
export async function verifyPin(pin: string, pinHash: string, pinSalt: string): Promise<boolean> {
  if (!PIN_PATTERN.test(pin) || pinHash === '') return false;
  const candidate = await computePinHash(pin, pinSalt);
  return candidate === pinHash.trim().toLowerCase();
}
