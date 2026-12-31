/**
 * 宠物选择弹窗：47 只宠物搜索 / 网格选择 / 当前选中高亮 / 随机选一只 / 确认取消。
 * 供班级管理（单个添加、编辑、批量指定、单人更换）与其它页面复用。
 * 基于共享 Dialog；搜索框复用共享 .cp-search-box；底部为左（随机 + 当前选择）右（取消 / 确认）两组。
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Dices, RefreshCw, Search, X } from 'lucide-react';
import type { PetDefinition } from '@class-pets/core';
import { Dialog } from '../../components/Dialog';
import { PetImage } from './PetImage';
import { usePetPack } from './usePetPack';
import { getPetDisplayName, randomPetId } from './petsPack';
import './pets.css';

export interface PetPickerModalProps {
  open: boolean;
  title?: string;
  description?: string;
  initialPetId?: string | null;
  /** 展示图使用的等级（1..8），默认 Lv.1 */
  level?: number | null;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: (petId: string, info: { random: boolean }) => void;
  onCancel: () => void;
}

function matchesQuery(pet: PetDefinition, keyword: string): boolean {
  if (keyword === '') return true;
  const haystack = `${pet.name} ${pet.id} ${pet.emoji ?? ''}`.toLowerCase();
  return haystack.includes(keyword);
}

export function PetPickerModal({
  open,
  title = '选择宠物',
  description,
  initialPetId = null,
  level = 1,
  confirmLabel = '确认选择',
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: PetPickerModalProps) {
  const { pack, pets, loading, error: packError, reload } = usePetPack();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialPetId);
  const [randomMode, setRandomMode] = useState(false);

  // 每次打开时重置为初始选中
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedId(initialPetId ?? null);
    setRandomMode(false);
  }, [open, initialPetId]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return pets.filter((pet) => matchesQuery(pet, keyword));
  }, [pets, query]);

  const selectedPet = pack && selectedId ? pack.pets.find((pet) => pet.id === selectedId) ?? null : null;
  const selectedName = selectedPet ? selectedPet.name : selectedId ? selectedId : '';

  function pickRandom(): void {
    const id = randomPetId(pets);
    if (id === null) return;
    setSelectedId(id);
    setRandomMode(true);
    setQuery('');
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const first = filtered[0];
    if (first) {
      setSelectedId(first.id);
      setRandomMode(false);
    }
  }

  function handleConfirm(): void {
    if (selectedId === null || busy) return;
    onConfirm(selectedId, { random: randomMode });
  }

  return (
    <Dialog
      open={open}
      title={title}
      {...(description !== undefined ? { description } : {})}
      onClose={onCancel}
      size="lg"
      busy={busy}
      footer={
        <div className="cp-picker-foot">
          <div className="cp-picker-foot-left">
            <button
              type="button"
              className="cp-btn cp-btn-secondary cp-btn-sm"
              onClick={pickRandom}
              disabled={busy || pets.length === 0}
              title="从素材包中随机抽一只宠物"
            >
              <Dices size={16} aria-hidden="true" />
              随机选一只
            </button>
            {selectedId !== null ? (
              <span className="cp-picker-foot-note" aria-live="polite">
                {randomMode ? '随机抽中：' : '已选择：'}
                <strong>{selectedName}</strong>
              </span>
            ) : (
              <span className="cp-picker-foot-note is-muted">尚未选择宠物</span>
            )}
          </div>
          <div className="cp-picker-foot-right">
            <button type="button" className="cp-btn cp-btn-secondary" onClick={onCancel} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className="cp-btn cp-btn-primary"
              onClick={handleConfirm}
              disabled={busy || selectedId === null || pets.length === 0}
            >
              {busy ? '处理中…' : confirmLabel}
            </button>
          </div>
        </div>
      }
    >
      {error ? (
        <div className="cp-banner cp-banner-danger cp-form-alert" role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {packError ? (
        <div className="cp-banner cp-banner-danger cp-form-alert" role="alert">
          <AlertTriangle size={17} aria-hidden="true" />
          <span style={{ flex: '1 1 auto' }}>宠物素材包加载失败：{packError}</span>
          <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={reload}>
            <RefreshCw size={14} aria-hidden="true" />
            重试
          </button>
        </div>
      ) : null}

      <form className="cp-search-box cp-picker-search" onSubmit={handleSearchSubmit} role="search">
        <Search size={17} className="cp-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="cp-input cp-search-input"
          placeholder="搜索宠物名称或 id，例如：羊驼 / llama"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="搜索宠物"
          data-autofocus
          disabled={busy}
        />
        {query !== '' ? (
          <button type="button" className="cp-search-clear" aria-label="清空搜索" onClick={() => setQuery('')}>
            <X size={15} aria-hidden="true" />
          </button>
        ) : null}
      </form>

      <div className="cp-picker-meta" aria-live="polite">
        {loading ? (
          '正在加载宠物素材包…'
        ) : (
          <>
            <span>
              显示 <strong>{filtered.length}</strong> / {pets.length} 只宠物
            </span>
            {randomMode && selectedId !== null ? (
              <span className="cp-badge cp-badge-primary">
                <Dices size={13} aria-hidden="true" />
                随机抽中 {getPetDisplayName(pack, selectedId)}
              </span>
            ) : null}
          </>
        )}
      </div>

      {loading ? (
        <div className="cp-picker-grid" aria-busy="true" aria-label="正在加载宠物">
          {Array.from({ length: 12 }, (_, index) => (
            <div className="cp-picker-tile is-skeleton" key={index} aria-hidden="true">
              <span className="cp-picker-skeleton-img cp-skeleton" />
              <span className="cp-picker-skeleton-line cp-skeleton" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="cp-picker-empty">
          <Search size={22} aria-hidden="true" />
          <p>{pets.length === 0 ? '暂时没有可选择的宠物（素材包为空或未加载）。' : `没有找到匹配「${query.trim()}」的宠物`}</p>
          {query !== '' ? (
            <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={() => setQuery('')}>
              清空搜索
            </button>
          ) : null}
        </div>
      ) : (
        <div className="cp-picker-grid" role="group" aria-label="宠物列表">
          {filtered.map((pet) => {
            const selected = selectedId === pet.id;
            return (
              <button
                key={pet.id}
                type="button"
                className={`cp-picker-tile${selected ? ' is-selected' : ''}`}
                aria-pressed={selected}
                title={`${pet.name}（${pet.id}）`}
                onClick={() => {
                  setSelectedId(pet.id);
                  setRandomMode(false);
                }}
                disabled={busy}
              >
                <PetImage petId={pet.id} level={level ?? 1} size="md" alt="" />
                <span className="cp-picker-name">{pet.name}</span>
                <span className="cp-picker-id" translate="no">
                  {pet.id}
                </span>
                {selected ? (
                  <span className="cp-picker-check" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
