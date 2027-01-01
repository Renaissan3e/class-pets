/**
 * 快照 schema 版本校验与迁移入口（清单 I1）。
 * 当前仅支持 schemaVersion === 1；更高版本拒绝载入并提示刷新。
 */
import { SCHEMA_VERSION } from './constants';
import { upgradeSnapshotRuleModel } from './rule-model';
import { validateSnapshot } from './schema';
import type { Snapshot } from './types';

export type MigrateErrorCode = 'UNSUPPORTED_SCHEMA_VERSION' | 'INVALID_SNAPSHOT';

export type SchemaVersionCheck =
  | { ok: true; version: number }
  | { ok: false; code: MigrateErrorCode; message: string };

export type MigrateResult =
  | { ok: true; snapshot: Snapshot; migrated: boolean; fromVersion: number; toVersion: number }
  | { ok: false; code: MigrateErrorCode; message: string; errors?: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 只检查 schemaVersion 字段：更高版本 → UNSUPPORTED_SCHEMA_VERSION（提示刷新） */
export function checkSchemaVersion(raw: unknown): SchemaVersionCheck {
  if (!isRecord(raw)) return { ok: false, code: 'INVALID_SNAPSHOT', message: '快照不是有效的 JSON 对象' };
  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, code: 'INVALID_SNAPSHOT', message: '快照缺少有效的 schemaVersion' };
  }
  if (version > SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      message: `快照版本 v${version} 高于当前支持的 v${SCHEMA_VERSION}，请刷新页面后再试`,
    };
  }
  if (version < SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      message: `不支持从 v${version} 迁移到 v${SCHEMA_VERSION}`,
    };
  }
  return { ok: true, version };
}

/**
 * 校验并（在存在旧版本迁移器时）迁移快照到当前版本。
 * 目前只有 v1：版本检查 + schema/不变量校验。
 */
export function migrateSnapshot(raw: unknown): MigrateResult {
  const versionCheck = checkSchemaVersion(raw);
  if (!versionCheck.ok) return versionCheck;

  // schemaVersion 仍为 1；规则模型升级在加载/校验时自动迁移（旧 archived/scope 规则 → 规则库 v2）。
  const upgraded = upgradeSnapshotRuleModel(raw);
  const result = validateSnapshot(upgraded.value);
  if (!result.ok) {
    return {
      ok: false,
      code: 'INVALID_SNAPSHOT',
      message: `快照校验失败（${result.errors.length} 处问题）`,
      errors: result.errors,
    };
  }
  return {
    ok: true,
    snapshot: result.snapshot,
    migrated: upgraded.migrated,
    fromVersion: versionCheck.version,
    toVersion: SCHEMA_VERSION,
  };
}
