/**
 * 宠物素材包加载（本地 public/pets/pets.json，不热链）。
 *  - 使用 import.meta.env.BASE_URL 拼接，兼容 GitHub Pages 子路径与 HashRouter；
 *  - 清单在模块级缓存，多张卡片共享一次请求；
 *  - 失败时由页面降级为 emoji + 主题色占位。
 */
import type { PetDefinition, PetPack } from '@class-pets/core';

function normalizedBase(): string {
  const raw = typeof import.meta.env.BASE_URL === 'string' && import.meta.env.BASE_URL !== '' ? import.meta.env.BASE_URL : './';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

/** 站点内静态资源相对路径 → 带 base 的可访问地址 */
export function assetUrl(path: string): string {
  return `${normalizedBase()}${path.replace(/^\/+/, '')}`;
}

export const PET_PACK_URL = assetUrl('pets/pets.json');

/** 宠物图片地址（pets.json 中 image 形如 pets/llama/level-1.webp） */
export function petImageUrl(image: string): string {
  return assetUrl(image);
}

let cachedPack: PetPack | null = null;
let inFlight: Promise<PetPack> | null = null;

export function getCachedPetPack(): PetPack | null {
  return cachedPack;
}

export async function loadPetPack(): Promise<PetPack> {
  if (cachedPack !== null) return cachedPack;
  if (inFlight !== null) return inFlight;

  inFlight = fetch(PET_PACK_URL)
    .then(async (response) => {
      if (!response.ok) throw new Error(`宠物素材清单加载失败（HTTP ${response.status}）`);
      const data = (await response.json()) as Partial<PetPack> | null;
      if (data === null || typeof data !== 'object' || !Array.isArray(data.pets)) {
        throw new Error('宠物素材清单格式不正确');
      }
      const pets = data.pets.filter(
        (pet): pet is PetDefinition =>
          pet !== null && typeof pet === 'object' && typeof pet.id === 'string' && Array.isArray(pet.stages),
      );
      cachedPack = { version: typeof data.version === 'number' ? data.version : 1, pets };
      return cachedPack;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}

export function buildPetMap(pack: PetPack | null): Map<string, PetDefinition> {
  const map = new Map<string, PetDefinition>();
  if (pack !== null) {
    for (const pet of pack.pets) map.set(pet.id, pet);
  }
  return map;
}
