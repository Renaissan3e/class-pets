/**
 * 宠物图片组件：按 petId + level（1..8）取对应阶段图。
 *
 * 降级链：
 *  1. 素材包加载中 → 骨架占位（.cp-skeleton）；
 *  2. 图片可加载 → <img>（lazy/async，加载失败 onError 切换）；
 *  3. 图片失败但宠物存在 → 宠物 color 圆形/圆角底 + emoji（+ 可选等级角标）；
 *  4. petId 缺失/未知 → pets/egg.webp；蛋图也失败 → 🥚 占位。
 */
import { useState, type CSSProperties } from 'react';
import { usePetPack } from './usePetPack';
import { EGG_IMAGE_PATH, clampPetLevel, findPet, getPetStage, joinAssetUrl } from './petsPack';
import './pets.css';

export type PetImageSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface PetImageProps {
  petId: string | null | undefined;
  /** 等级 1..8（对应素材阶段 Lv.1–Lv.8）；缺省按 Lv.1（蛋）展示 */
  level?: number | null;
  size?: PetImageSize;
  /** 无障碍文本；留空表示装饰性图片（aria-hidden） */
  alt?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  shape?: 'rounded' | 'circle';
  /** 右下角等级角标（Lv.N；xs/sm 尺寸下自动隐藏） */
  showLevelBadge?: boolean;
}

const EGG_URL = joinAssetUrl(EGG_IMAGE_PATH);
const FALLBACK_COLOR = 'var(--cp-surface-muted)';

export function PetImage({
  petId,
  level,
  size = 'md',
  alt = '',
  className = '',
  loading = 'lazy',
  shape = 'rounded',
  showLevelBadge = false,
}: PetImageProps) {
  const { pack, loading: packLoading } = usePetPack();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const lv = clampPetLevel(level);
  const pet = findPet(pack, petId ?? null);
  const stage = pet ? getPetStage(pack, petId, lv) : null;
  const wrapperClass = ['cp-pet', `cp-pet--${size}`, `cp-pet--${shape}`, className].filter(Boolean).join(' ');
  const decorative = alt === '';
  const a11y = decorative ? { 'aria-hidden': true as const } : { role: 'img' as const, 'aria-label': alt };

  // 素材包首次加载中：显示骨架，避免所有头像闪一下蛋图
  if (pack === null && packLoading) {
    return (
      <span className={`${wrapperClass} is-loading`} {...a11y}>
        <span className="cp-pet-skeleton cp-skeleton" />
      </span>
    );
  }

  const stageSrc = stage ? joinAssetUrl(stage.image) : null;
  const src = stageSrc ?? EGG_URL;
  const failed = failedSrc === src;

  if (failed) {
    const emoji = pet ? pet.emoji?.trim() || '🐾' : '🥚';
    const color = pet?.color?.trim() || FALLBACK_COLOR;
    return (
      <span className={`${wrapperClass} is-fallback`} {...a11y}>
        <span className="cp-pet-fallback" style={{ backgroundColor: color } as CSSProperties}>
          <span className="cp-pet-emoji" aria-hidden="true">
            {emoji}
          </span>
        </span>
        {showLevelBadge ? (
          <span className="cp-pet-badge" aria-hidden="true">
            Lv.{lv}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <span className={wrapperClass} {...a11y}>
      <img
        className="cp-pet-img"
        src={src}
        alt={decorative ? '' : alt}
        loading={loading}
        decoding="async"
        draggable={false}
        onError={() => setFailedSrc(src)}
      />
      {showLevelBadge ? (
        <span className="cp-pet-badge" aria-hidden="true">
          Lv.{lv}
        </span>
      ) : null}
    </span>
  );
}

/** 圆形头像变体（列表/选择器里使用） */
export function PetAvatar(props: Omit<PetImageProps, 'shape'>) {
  return <PetImage {...props} shape="circle" />;
}
