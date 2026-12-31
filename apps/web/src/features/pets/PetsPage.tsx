/**
 * 宠物图鉴页（#/pets）：只读展示素材包全部宠物 × 8 阶段（Lv.1–Lv.8）。
 * 素材来自酷课堂™ 班级宠物园，已获作者授权，本地打包于 public/pets/。
 * 视觉：3 列紧凑卡（1440）、每卡 8 阶段小图（≤560 为 4 列两行）、懒加载。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ImageOff, PawPrint, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { PET_STAGE_COUNT, type PetDefinition } from '@class-pets/core';
import { PetImage } from './PetImage';
import { usePetPack } from './usePetPack';
import { PET_LICENSE_PATH, joinAssetUrl } from './petsPack';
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
  const stageCount = pets.length * PET_STAGE_COUNT;
  const licenseHref = joinAssetUrl(PET_LICENSE_PATH);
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
          <p>
            素材包共 {pets.length || 47} 只宠物 × {PET_STAGE_COUNT} 个成长阶段（Lv.1–Lv.8），学生等级 N 对应第 N 张图。
          </p>
        </div>
        <div className="cp-pets-stats" aria-label="素材包统计">
          <span className="cp-badge cp-badge-primary">
            <PawPrint size={13} aria-hidden="true" />
            {pets.length} 只宠物
          </span>
          <span className="cp-badge cp-badge-neutral">
            <ImageOff size={13} aria-hidden="true" />
            {stageCount} 张阶段图
          </span>
          <span className="cp-badge cp-badge-success">
            <ShieldCheck size={13} aria-hidden="true" />
            已获授权 · 本地打包
          </span>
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
            页面其它功能不受影响：缺失图片的宠物会自动降级为 emoji 圆形占位。请确认 <code>public/pets/pets.json</code> 可访问后重试。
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

      <section className="cp-pets-license" aria-label="素材来源与授权说明">
        <div className="cp-pets-license-icon" aria-hidden="true">
          <ShieldCheck size={18} />
        </div>
        <div className="cp-pets-license-text">
          <strong>素材来源与授权</strong>
          <p>
            宠物阶段图、蛋图与 <code>pets.json</code> 来自 <strong>酷课堂™ 班级宠物园（ClassPetGarden）</strong>，已获参考站作者授权在本项目中使用。
            素材已下载并本地打包在 <code>public/pets/</code>，运行时不请求参考站；仅限本项目使用，不得单独再分发或用于商业用途。
            原始授权沟通记录请与 <code>public/pets/LICENSE.md</code> 一并留存。
          </p>
        </div>
        <a className="cp-btn cp-btn-secondary cp-btn-sm cp-pets-license-link" href={licenseHref} target="_blank" rel="noreferrer">
          查看 LICENSE.md
        </a>
      </section>
    </div>
  );
}
