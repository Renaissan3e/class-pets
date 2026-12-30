/**
 * 宠物素材包加载与缓存（public/pets/pets.json，只读）。
 *
 * 素材包规范（与 core 的 petPackSchema 对齐）：
 *   { version: 1, pets: [{ id, name, emoji?, color?, stages: [{ level: 1..8, label, image }] }] }
 * 每只宠物 8 阶段、level 1..8；petStageIndex(level) = level - 1。
 * 图片路径（"pets/<id>/level-<n>.webp"）相对站点根，拼接时统一处理 Vite 的 BASE_URL（'./'、'/'、'/repo/' 均可）。
 */
import { petPackSchema, type PetDefinition, type PetPack, type PetStage } from '@class-pets/core';

export const PET_PACK_PATH = 'pets/pets.json';
export const PET_LICENSE_PATH = 'pets/LICENSE.md';
export const EGG_IMAGE_PATH = 'pets/egg.webp';
export const PET_PACK_VERSION = 1;
export const PET_LEVEL_MIN = 1;
export const PET_LEVEL_MAX = 8;

/**
 * 把素材包里的相对路径拼到站点 base 上：
 *  - base './'  + 'pets/llama/level-1.webp' → './pets/llama/level-1.webp'
 *  - base '/'   + '/pets/llama/level-1.webp' → '/pets/llama/level-1.webp'
 *  - base '/repo/' + 'pets/pets.json' → '/repo/pets/pets.json'
 * 不会出现双斜杠或缺少斜杠。外链（http/https/data 等）原样返回。
 */
export function joinAssetUrl(path: string, base: string = import.meta.env.BASE_URL ?? './'): string {
  const raw = String(path ?? '').trim();
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) return raw;
  const cleanPath = raw.replace(/^\/+/, '');
  let prefix = base === '' ? './' : base;
  if (!prefix.endsWith('/')) prefix = `${prefix}/`;
  return `${prefix}${cleanPath}`;
}

/** 等级 → 素材阶段 level（1..8），非法值回退到 1 */
export function clampPetLevel(level: number | null | undefined): number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return PET_LEVEL_MIN;
  return Math.min(PET_LEVEL_MAX, Math.max(PET_LEVEL_MIN, Math.round(level)));
}

// ---------------------------------------------------------------------------
// 加载与缓存（模块级 Promise 缓存：并发调用只请求一次）
// ---------------------------------------------------------------------------

let cachedPromise: Promise<PetPack> | null = null;
let cachedPack: PetPack | null = null;

/** 同步读取已加载完成的素材包；尚未加载/加载失败返回 null */
export function getCachedPetPack(): PetPack | null {
  return cachedPack;
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message !== '') return error.message;
  return String(error);
}

/**
 * 加载并校验宠物素材包；成功后缓存 Promise 与结果。
 * 失败时清空缓存（下次调用/重试会重新请求），错误信息为可直接展示的中文。
 */
export function loadPetPack(options: { force?: boolean } = {}): Promise<PetPack> {
  if (options.force === true) {
    cachedPromise = null;
    cachedPack = null;
  }
  if (cachedPromise !== null) return cachedPromise;

  const request = (async (): Promise<PetPack> => {
    const url = joinAssetUrl(PET_PACK_PATH);
    let response: Response;
    try {
      response = await fetch(url, { cache: 'no-cache' });
    } catch {
      throw new Error('无法读取宠物素材包（pets/pets.json），请检查本地静态资源是否可访问');
    }
    if (!response.ok) {
      throw new Error(`读取宠物素材包失败（HTTP ${response.status}）`);
    }
    let raw: unknown;
    try {
      raw = await response.json();
    } catch {
      throw new Error('宠物素材包 pets.json 不是有效的 JSON 文件');
    }
    const parsed = petPackSchema.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const where = first && first.path.length > 0 ? `${first.path.join('.')} ` : '';
      throw new Error(`宠物素材包格式不正确：${where}${first?.message ?? '未知校验错误'}`);
    }
    const pack = parsed.data as PetPack;
    if (pack.version !== PET_PACK_VERSION) {
      throw new Error(`不支持的宠物素材包版本：${String(pack.version)}（需要 version ${PET_PACK_VERSION}）`);
    }
    const seen = new Set<string>();
    for (const pet of pack.pets) {
      if (seen.has(pet.id)) throw new Error(`宠物素材包中存在重复的宠物 id：${pet.id}`);
      seen.add(pet.id);
    }
    cachedPack = pack;
    return pack;
  })();

  cachedPromise = request.catch((error: unknown) => {
    cachedPromise = null;
    cachedPack = null;
    throw new Error(toErrorMessage(error));
  });
  return cachedPromise;
}

/** 仅测试/重置用：清空模块级缓存 */
export function resetPetPackCache(): void {
  cachedPromise = null;
  cachedPack = null;
}

// ---------------------------------------------------------------------------
// 查询工具
// ---------------------------------------------------------------------------

export function findPet(pack: PetPack | null | undefined, petId: string | null | undefined): PetDefinition | null {
  if (!pack || !petId) return null;
  return pack.pets.find((pet) => pet.id === petId) ?? null;
}

/** 按等级（1..8）取对应阶段；找不到对应 level 时回退到相邻阶段，宠物不存在返回 null */
export function getPetStage(
  pack: PetPack | null | undefined,
  petId: string | null | undefined,
  level: number | null | undefined,
): PetStage | null {
  const pet = findPet(pack, petId);
  if (!pet || pet.stages.length === 0) return null;
  const lv = clampPetLevel(level);
  const exact = pet.stages.find((stage) => stage.level === lv);
  if (exact) return exact;
  const index = Math.min(pet.stages.length - 1, Math.max(0, lv - PET_LEVEL_MIN));
  return pet.stages[index] ?? null;
}

/** 宠物展示名：素材包缺失时回退到 petId / 占位文案 */
export function getPetDisplayName(pack: PetPack | null | undefined, petId: string | null | undefined): string {
  const pet = findPet(pack, petId);
  if (pet) return pet.name;
  const id = typeof petId === 'string' ? petId.trim() : '';
  return id === '' ? '未分配宠物' : id;
}

/** 从已加载的 pets 中随机取一只（空列表返回 null） */
export function randomPetId(pets: readonly PetDefinition[]): string | null {
  if (pets.length === 0) return null;
  const index = Math.floor(Math.random() * pets.length);
  return pets[index]?.id ?? null;
}
