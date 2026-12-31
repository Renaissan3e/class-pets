/**
 * 浏览器侧 CommandContext 工厂：注入当前时间、设备引用与 ID 生成。
 * 核心包保持纯函数，不直接访问 Date/crypto/localStorage。
 */
import type { CommandContext, DeviceConfig, DeviceRef, ID } from '@class-pets/core';

export const DEVICE_CONFIG_STORAGE_KEY = 'class-pets:config';
export const DEVICE_ID_STORAGE_KEY = 'class-pets:device-id';

/** 生成带前缀的 ID（浏览器优先 crypto.randomUUID；Node/测试回退到随机串） */
export function createId(prefix: string): ID {
  const cryptoObj = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto : undefined;
  let random: string;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    random = cryptoObj.randomUUID().replace(/-/g, '').slice(0, 14);
  } else {
    random = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `${prefix}_${random}`;
}

/** 本地日期 YYYY-MM-DD（浏览器本地时区） */
export function formatLocalDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 读取已保存的本机设备配置（仅 localStorage，不进快照；兼容旧版本遗留字段） */
export function readDeviceConfig(): DeviceConfig | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(DEVICE_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeviceConfig>;
    if (typeof parsed.deviceId !== 'string' || typeof parsed.deviceName !== 'string') return null;
    return {
      deviceId: parsed.deviceId,
      deviceName: parsed.deviceName,
      workerUrl: typeof parsed.workerUrl === 'string' ? parsed.workerUrl : '',
      syncToken: typeof parsed.syncToken === 'string' ? parsed.syncToken : '',
      autoSync: parsed.autoSync !== false,
    };
  } catch {
    return null;
  }
}

/** 本机设备引用（已保存的本机设备名优先；否则用 localStorage 中持久化的随机设备 id） */
export function getLocalDeviceRef(): DeviceRef {
  const config = readDeviceConfig();
  if (config && config.deviceName.trim() !== '') {
    return { deviceId: config.deviceId, deviceName: config.deviceName };
  }
  if (typeof window === 'undefined' || !window.localStorage) {
    return { deviceId: 'dev_headless', deviceName: '本机设备' };
  }
  try {
    let deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!deviceId) {
      deviceId = createId('dev');
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
    }
    return { deviceId, deviceName: '本机设备' };
  } catch {
    return { deviceId: 'dev_local', deviceName: '本机设备' };
  }
}

/** 为每条命令生成新的 CommandContext（时间取当下，设备取本机） */
export function createCommandContext(now: Date = new Date(), device: DeviceRef = getLocalDeviceRef()): CommandContext {
  return {
    now: now.toISOString(),
    device,
    newId: createId,
  };
}
