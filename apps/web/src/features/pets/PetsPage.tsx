/**
 * 宠物图鉴页（#/pets）：只读展示素材包全部宠物 × 8 阶段（Lv.1–Lv.8）。
 * 视觉：3 列紧凑卡（1440）、每卡 8 阶段小图（≤560 为 4 列两行）、懒加载。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, Search, X } from 'lucide-react';
import { PET_STAGE_COUNT, type PetDefinition } from '@class-pets/core';
import { PetImage } from './PetImage';
import { usePetPack } from './usePetPack';
import './pets.css';

const STAGE_LABELS = Array.from({ length: PET_STAGE_COUNT }, (_, index) => `Lv.${index + 1}`);

function matchesQuery(pet: PetDefinition, rawKeyword: string): boolean {
  const keyword = rawKeyword.trim().toLowerCase();
  if (keyword === '') return true;
  return `${pet.name} ${pet.id} ${pet.emoji ?? ''}`.toLowerCase().includes(keyword);
}

/**
 * 单只宠物卡：用 IntersectionObserver 做「进入视口附近才挂载 <img>」的门控，
 * 挂载后仍保留原生 loading="lazy" + decoding="async"（E.8 不可破坏项）。
 * 这样首屏只请求可见的几行（约 100–130 张），而不是浏览器懒加载阈值内的 300+ 张。
 */
function PetCard({ pet }: { pet: PetDefinition }) {
  const cardRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (active) return;
    const node = cardRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setActive(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActive(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [active]);

  return (
    <article className="cp-pets-card" ref={cardRef}>
      <header className="cp-pets-card-head">
        <span
          className="cp-pets-emoji"
          style={{ backgroundColor: pet.color ?? 'var(--cp-surface-muted)' }}
          aria-hidden="true"
        >
          {pet.emoji?.trim() || '🐾'}
        </span>
        <div className="cp-pets-card-title">
          <h3>{pet.name}</h3>
          <code translate="no">{pet.id}</code>
        </div>
      </header>
      <div className="cp-pets-stages" role="list" aria-label={`${pet.name} 的 ${PET_STAGE_COUNT} 个成长阶段`}>
        {pet.stages.map((stage, index) => {
          const label = stage.label || STAGE_LABELS[index] || `Lv.${stage.level}`;
          return (
            <figure className="cp-pets-stage" key={stage.level} role="listitem" title={`${pet.name} · ${label}`}>
              {active ? (
                <PetImage petId={pet.id} level={stage.level} size="md" alt={`${pet.name} ${label}`} loading="lazy" />
              ) : (
                <span className="cp-pet cp-pet--md cp-pets-stage-ph" aria-hidden="true" />
              )}
              <figcaption>{label}</figcaption>
            </figure>
          );
        })}
      </div>
    </article>
  );
}

export default function PetsPage() {
  const { pets, loading, error, reload } = usePetPack();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => pets.filter((pet) => matchesQuery(pet, query)), [pets, query]);
  const trimmedQuery = query.trim();
  const countText = loading
    ? '正在载入素材包…'
    : error
      ? '素材包未载入'
      : trimmedQuery === ''
        ? `共 ${pets.length} 只`
        : `匹配 ${filtered.length} / ${pets.length} 只`;

  return (
    <div className="cp-pets-page">
      <header className="cp-page-header">
        <div>
          <h2>宠物图鉴</h2>
          <p>学生等级 N 对应第 N 张阶段图（Lv.1–Lv.8）。</p>
        </div>
      </header>

      <div className="cp-pets-toolbar" role="search">
        <div className="cp-search-box cp-pets-search">
          <Search size={17} className="cp-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="cp-input cp-search-input"
            placeholder="搜索名称、id 或 emoji（如 羊驼 / llama）"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="搜索宠物"
          />
          {query !== '' ? (
            <button type="button" className="cp-search-clear" aria-label="清空搜索" onClick={() => setQuery('')}>
              <X size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <span className="cp-pets-toolbar-count" aria-live="polite">
          {countText}
        </span>
      </div>

      {loading ? (
        <section className="cp-pets-grid" aria-busy="true" aria-label="正在加载宠物图鉴">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="cp-pets-card is-skeleton" key={index} aria-hidden="true">
              <div className="cp-pets-card-head">
                <span className="cp-pets-skeleton-emoji cp-skeleton" />
                <span className="cp-pets-skeleton-title cp-skeleton" />
              </div>
              <div className="cp-pets-stages">
                {STAGE_LABELS.map((label) => (
                  <span className="cp-pets-skeleton-stage cp-skeleton" key={label} />
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : error ? (
        <section className="cp-card cp-empty" role="alert">
          <div className="cp-empty-icon cp-pets-error-icon">
            <AlertTriangle size={22} aria-hidden="true" />
          </div>
          <h3>宠物素材包加载失败</h3>
          <p>{error}</p>
          <p className="cp-pets-error-hint">
            缺失图片会自动降级为 emoji 占位；请确认 <code>public/pets/pets.json</code> 可访问后重试。
          </p>
          <div className="cp-empty-actions">
            <button type="button" className="cp-btn cp-btn-primary" onClick={reload}>
              <RefreshCw size={16} aria-hidden="true" />
              重新加载
            </button>
          </div>
        </section>
      ) : filtered.length === 0 ? (
        <section className="cp-card cp-empty">
          <div className="cp-empty-icon">
            <Search size={22} aria-hidden="true" />
          </div>
          <h3>{pets.length === 0 ? '素材包里还没有宠物' : `没有找到匹配「${trimmedQuery}」的宠物`}</h3>
          <p>{pets.length === 0 ? '请检查 public/pets/pets.json 是否包含宠物数据。' : '试试更短的关键词，或按英文 id 搜索（例如 panda）。'}</p>
          {query !== '' ? (
            <div className="cp-empty-actions">
              <button type="button" className="cp-btn cp-btn-secondary" onClick={() => setQuery('')}>
                清空搜索
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="cp-pets-grid" aria-label="宠物列表">
          {filtered.map((pet) => (
            <PetCard pet={pet} key={pet.id} />
          ))}
        </section>
      )}
    </div>
  );
}
