/**
 * 宠物素材包 React Hook：组件内共享模块级缓存，挂载时按需加载。
 * 任一实例加载成功/失败后通过模块级监听广播，所有已挂载的 PetImage / 选择器同步更新
 * （避免某处重试成功、其它位置仍停留在旧的失败/加载状态）。
 */
import { useCallback, useEffect, useState } from 'react';
import type { PetDefinition, PetPack } from '@class-pets/core';
import { getCachedPetPack, loadPetPack } from './petsPack';

export interface PetPackView {
  pack: PetPack | null;
  pets: PetDefinition[];
  loading: boolean;
  error: string | null;
  /** 加载失败后重试（成功后所有使用该 Hook 的组件会一起更新） */
  reload: () => void;
}

const EMPTY_PETS: PetDefinition[] = [];

type PackListener = (pack: PetPack | null, error: string | null) => void;

/** 当前已挂载 Hook 实例的监听器集合（非 React 状态，模块级单例） */
const listeners = new Set<PackListener>();

function publishPackResult(pack: PetPack | null, error: string | null): void {
  for (const listener of [...listeners]) listener(pack, error);
}

export function usePetPack(): PetPackView {
  const [pack, setPack] = useState<PetPack | null>(() => getCachedPetPack());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(() => getCachedPetPack() === null);
  const [attempt, setAttempt] = useState(0);

  // 订阅其它实例触发的加载结果
  useEffect(() => {
    const listener: PackListener = (nextPack, nextError) => {
      setPack(nextPack);
      setError(nextError);
      setLoading(false);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    const existing = getCachedPetPack();
    if (existing !== null) {
      setPack(existing);
      setError(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    loadPetPack()
      .then((loaded) => {
        if (alive) publishPackResult(loaded, null);
      })
      .catch((cause: unknown) => {
        if (alive) publishPackResult(null, cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const reload = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  return {
    pack,
    pets: pack?.pets ?? EMPTY_PETS,
    loading: loading && pack === null,
    error,
    reload,
  };
}
