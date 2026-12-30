/**
 * 宠物图鉴页（#/pets）：只读展示素材包全部宠物 × 8 阶段（Lv.1–Lv.8）。
 * 素材来自酷课堂™ 班级宠物园，已获作者授权，本地打包于 public/pets/。
 */
import { useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, ImageOff, PawPrint, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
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

export default function PetsPage() {
  const { pets, loading, error, reload } = usePetPack();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => pets.filter((pet) => matchesQuery(pet, query)), [pets, query]);
  const stageCount = pets.length * PET_STAGE_COUNT;
  const licenseHref = joinAssetUrl(PET_LICENSE_PATH);

  return (
    <div className="cp-pets-page">
      <header className="cp-page-header">
        <div>
          <span className="cp-eyebrow">
            <BookOpen size={14} aria-hidden="true" />
            PET GALLERY · 宠物图鉴
          </span>
          <h2>授权宠物图鉴</h2>
          <p>
            素材包共 <strong>{pets.length || 47}</strong> 只宠物，每只 <strong>{PET_STAGE_COUNT}</strong> 个成长阶段（Lv.1–Lv.8 每级一张图）。
            学生的宠物形象随等级逐级变化：Lv.N 对应素材阶段索引 N−1（Lv.1 → 第 1 张图，…，Lv.8 → 第 8 张图）。
          </p>
        </div>
        <div className="cp-pets-stats" aria-label="素材包统计">
          <span className="cp-badge cp-badge-primary">
            <PawPrint size={14} aria-hidden="true" />
            {pets.length} 只宠物
          </span>
          <span className="cp-badge cp-badge-neutral">
            <ImageOff size={14} aria-hidden="true" />
            {stageCount} 张阶段图
          </span>
          <span className="cp-badge cp-badge-success">
            <ShieldCheck size={14} aria-hidden="true" />
            已获授权 · 本地打包
          </span>
        </div>
      </header>

      <section className="cp-card cp-card-compact cp-pets-toolbar" aria-label="搜索与筛选">
        <div className="cp-search-box">
          <Search size={17} className="cp-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="cp-input cp-search-input"
            placeholder="按名称、id 或 emoji 搜索，例如：羊驼 / llama"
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
          {loading ? '正在载入素材包…' : error ? '素材包未载入' : query.trim() === '' ? `共 ${pets.length} 只` : `匹配 ${filtered.length} / ${pets.length} 只`}
        </span>
        {query.trim() !== '' ? (
          <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={() => setQuery('')}>
            清空筛选
          </button>
        ) : null}
      </section>

      {loading ? (
        <section className="cp-pets-grid" aria-busy="true" aria-label="正在加载宠物图鉴">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="cp-pets-card is-skeleton" key={index} aria-hidden="true">
              <div className="cp-pets-card-head">
                <span className="cp-pets-skeleton-emoji" />
                <span className="cp-pets-skeleton-title" />
              </div>
              <div className="cp-pets-stages">
                {STAGE_LABELS.map((label) => (
                  <span className="cp-pets-skeleton-stage" key={label} />
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : error ? (
        <section className="cp-card cp-empty" role="alert">
          <div className="cp-empty-icon is-danger">
            <AlertTriangle size={30} aria-hidden="true" />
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
            <Search size={28} aria-hidden="true" />
          </div>
          <h3>{pets.length === 0 ? '素材包里还没有宠物' : `没有找到匹配「${query.trim()}」的宠物`}</h3>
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
            <article className="cp-pets-card" key={pet.id}>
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
                  <code>{pet.id}</code>
                </div>
                <span className="cp-badge cp-badge-neutral cp-pets-card-count">{pet.stages.length} 阶段</span>
              </header>
              <div className="cp-pets-stages" role="list" aria-label={`${pet.name} 的 ${PET_STAGE_COUNT} 个成长阶段`}>
                {pet.stages.map((stage, index) => {
                  const label = stage.label || STAGE_LABELS[index] || `Lv.${stage.level}`;
                  return (
                    <figure className="cp-pets-stage" key={stage.level} role="listitem" title={`${pet.name} · ${label}`}>
                      <PetImage
                        petId={pet.id}
                        level={stage.level}
                        size="md"
                        alt={`${pet.name} ${label}`}
                        loading="lazy"
                      />
                      <figcaption>{label}</figcaption>
                    </figure>
                  );
                })}
              </div>
            </article>
          ))}
        </section>
      )}

      <section className="cp-pets-license" aria-label="素材来源与授权说明">
        <div className="cp-pets-license-icon" aria-hidden="true">
          <ShieldCheck size={20} />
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
