/**
 * 班级宠物（Class Pets）领域类型契约 —— 冻结版
 *
 * 与工程清单 v1.1 第 5.2 节一致，并按用户最终确认调整：
 *  - 宠物素材为「每只 8 阶段」（Lv.1–Lv.8 每级一张图），不再使用 4 阶段 stageOf 映射；
 *  - 等级仍为 8 级，默认阈值 [0, 3, 8, 14, 21, 29, 37, 46]；
 *  - Student.petId 不变（素材包由 public/pets 提供，缺失时由 UI 降级占位）。
 *
 * 本文件只包含类型，不包含运行时代码。
 */

export type ID = string;
/** ISO UTC 时间戳，例：2026-12-30T09:00:00.000Z */
export type ISODateTime = string;
/** 本地日期，例：2026-12-30 */
export type LocalDate = string;

export interface DeviceRef {
  deviceId: string;
  deviceName: string;
}

// ---------------------------------------------------------------------------
// 快照（单快照设计：整个状态是一个 Snapshot JSON）
// ---------------------------------------------------------------------------

export interface Snapshot {
  schemaVersion: 1;
  app: 'class-pets';
  /** 基于的云端修订号；未上传为 0；Worker 写入时改为新修订号 */
  revision: number;
  clientUpdatedAt: ISODateTime;
  serverUpdatedAt: ISODateTime | null;
  lastModifiedBy: DeviceRef | null;
  term: TermInfo;
  archives: TermArchive[];
  classes: ClassRoom[];
  students: Student[];
  /** 通用规则库（scope='all'）与各班级规则副本（scope=classId）统一存放 */
  rules: Rule[];
  /** 规则模型版本：4 = 通用规则库 + 班级独立规则库（默认规则库含可手动练习满分）；旧快照缺省，加载时迁移 */
  ruleModelVersion?: 4;
  /** 列策略记忆（仅保存老师手工覆盖过的列策略） */
  templates: FeedbackTemplate[];
  /** 嵌入图片哈希 → 语义 */
  imageLibrary: ImageLabel[];
  batches: ScoringBatch[];
  settings: Settings;
}

export interface TermInfo {
  id: ID;
  name: string;
  startedAt: LocalDate;
}

export interface ClassRoom {
  id: ID;
  name: string;
  sortOrder: number;
  createdAt: ISODateTime;
  /** 删除有学生的班级 = 归档班级 + 学生软删；空班级直接物理删除 */
  archived?: boolean;
}

export interface Student {
  id: ID;
  classId: ID;
  /** 必填；班内唯一（忽略大小写/多余空格） */
  englishName: string;
  chineseName?: string;
  studentNo?: string;
  /** 宠物素材 id（对应 public/pets/pets.json），缺失时 UI 占位 */
  petId: string;
  /** 整数，>= 0（单一净成长值） */
  growth: number;
  sortOrder: number;
  /** 软删除 = false；历史仍可读 */
  active: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

// ---------------------------------------------------------------------------
// 规则库
// ---------------------------------------------------------------------------

export type RuleCategory = '学习类指标' | '行为类指标' | '健康类指标' | (string & {});

export interface RuleManual {
  enabled: boolean;
  direction: 'add' | 'deduct';
  /** 正整数 1..100；实际分值 = direction === 'add' ? points : -points */
  points: number;
}

export interface Rule {
  id: ID;
  name: string;
  aliases: string[];
  category: RuleCategory;
  /** 'all' = 通用规则库（跨班模板）；classId = 某班自己的规则副本 */
  scope: 'all' | ID;
  /** 手动加减分配置；null = 不提供手动分值（也不可被自动导入触发） */
  manual: RuleManual | null;
  /** 是否可被自动导入触发（默认规则见 constants.DEFAULT_RULES） */
  autoImport: boolean;
  /**
   * 班级规则来源：创建副本时对应的通用规则 id。
   * - 通用规则库规则不设置；
   * - 从通用库加入班级的规则设置此字段，通用库删除/重置时按此移除；
   * - 旧快照迁移出的班级专属规则（旧 scope=classId）无此字段，保持独立。
   */
  sourceRuleId?: ID;
  /**
   * @deprecated 旧版“停用”字段已取消。仅保留可选类型用于旧前端兼容；
   * 新快照不会写入该字段，旧快照加载/校验时迁移清理。
   */
  archived?: boolean;
  sortOrder: number;
}

// ---------------------------------------------------------------------------
// 列策略 / 模板
// ---------------------------------------------------------------------------

export type ColumnPolicyKind =
  | 'attendance'
  | 'classroom_record'
  | 'dictation'
  | 'recitation'
  | 'copy'
  | 'practice'
  | 'oral_days'
  | 'ignore';

export interface TemplateColumn {
  /** normalizeHeader(name) 的结果 */
  normalized: string;
  /** 原始列名（展示用） */
  name: string;
  policy: ColumnPolicyKind;
}

export interface FeedbackTemplate {
  id: ID;
  /** 例：E4睿学WX7 列策略 */
  name: string;
  /** null = 共享 */
  classId: ID | null;
  /** 仅保存老师手工覆盖过的列策略 */
  columns: TemplateColumn[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  lastUsedAt: ISODateTime;
}

export type ImageLabelValue = 'done' | 'not_done' | 'absent' | 'na' | 'ignore';

export interface ImageLabel {
  /** 图片字节 SHA-256 前 16 位 hex */
  hash: string;
  label: ImageLabelValue;
  firstSeenAt: ISODateTime;
  note?: string;
}

// ---------------------------------------------------------------------------
// 批次记账
// ---------------------------------------------------------------------------

export type BatchKind = 'manual' | 'import' | 'correction';
export type BatchStatus = 'active' | 'undone' | 'superseded';

export interface ImportSource {
  fileName: string;
  sheetName: string;
  title: string;
  templateId: ID | null;
  lessonNo: number;
  lessonDate: LocalDate | null;
  parsedAt: ISODateTime;
  /** 工作表有效内容（可见学生行 + 列名 + 值 + 口语颜色）的稳定哈希，用于跳过/更正判断 */
  sourceHash: string;
  /** 被跳过的隐藏行学生名 */
  hiddenSkipped: string[];
  /** 是否勾选了「包含隐藏行」 */
  hiddenIncluded: boolean;
  /** 可见 + 隐藏数据行总数 */
  totalRows: number;
  /** 未匹配且选择忽略的学生名 */
  unmatchedIgnored: string[];
}

export interface BatchEffect {
  ruleId: ID;
  ruleName: string;
  /** 触发时规则分值快照（可正可负；更正批次为每规则差值） */
  points: number;
  /** 来源列；手动批次为 '手动'，更正批次为 '更正' */
  columnName: string;
  /** 原始值展示文本（图片为 [图片:done] 等） */
  rawText: string;
}

export interface BatchRuleTotal {
  ruleId: ID;
  ruleName: string;
  points: number;
}

export interface BatchStudent {
  studentId: ID;
  rawName: string;
  /** 本批次实际生效效果（可为空：仅记录、无变化） */
  effects: BatchEffect[];
  /** 本学生按规则汇总（更正批次为差值）；与 effects 按 ruleId 汇总一致 */
  ruleTotals: BatchRuleTotal[];
  /** Σ ruleTotals.points */
  requestedDelta: number;
  /** 考虑 0 下限后的实际变化：max(0, growthBefore + requestedDelta) − growthBefore */
  appliedDelta: number;
}

export interface ScoringBatch {
  id: ID;
  kind: BatchKind;
  classId: ID;
  termId: ID;
  /** 例：第 16 课 · 反馈表导入 / 积极发言 · 3 人 */
  title: string;
  createdAt: ISODateTime;
  createdBy: DeviceRef;
  status: BatchStatus;
  undoneAt?: ISODateTime;
  supersededBy?: ID;
  correctionOf?: ID;
  source?: ImportSource;
  /** 本批次涉及的所有规则（自定义分值为 { ruleId: 'custom', ruleName: '自定义分值' }） */
  ruleRefs: { ruleId: ID; ruleName: string }[];
  students: BatchStudent[];
}

// ---------------------------------------------------------------------------
// 学期归档
// ---------------------------------------------------------------------------

export interface TermArchiveSnapshot {
  classes: ClassRoom[];
  students: Student[];
  rules: Rule[];
  ruleModelVersion?: 4;
  templates: FeedbackTemplate[];
  imageLibrary: ImageLabel[];
  batches: ScoringBatch[];
  levelThresholds: number[];
}

export interface TermArchive {
  id: ID;
  name: string;
  startedAt: LocalDate;
  endedAt: LocalDate;
  archivedAt: ISODateTime;
  summary: {
    classCount: number;
    studentCount: number;
    batchCount: number;
    totalGrowth: number;
    activeBatchCount: number;
  };
  snapshot: TermArchiveSnapshot;
}

// ---------------------------------------------------------------------------
// 设置
// ---------------------------------------------------------------------------

export type DisplayNameMode = 'english' | 'chinese' | 'both';

export interface BoardSettings {
  /** 大屏轮询间隔（秒），15–300，默认 45 */
  pollSeconds: number;
  pinHash: string | null;
  pinSalt: string | null;
}

export interface ImportScoringSettings {
  /** 默写不合格阈值，默认 60（数字 < 阈值 → 不合格） */
  dictationNotQualifiedBelow: number;
  /** 上课迟到每生每课最多扣一次，默认 true */
  latenessOncePerLesson: boolean;
  /** 未完成作业按列累计，默认 true */
  notDoneStacksPerItem: boolean;
}

export interface Settings {
  displayNameMode: DisplayNameMode;
  /** 默认 [0, 3, 8, 14, 21, 29, 37, 46]，长度 8、首项 0、严格递增整数 */
  levelThresholds: number[];
  board: BoardSettings;
  importScoring: ImportScoringSettings;
}

// ---------------------------------------------------------------------------
// 设备本地数据（不计入快照）
// ---------------------------------------------------------------------------

/** localStorage: 'class-pets:config' */
export interface DeviceConfig {
  deviceId: string;
  deviceName: string;
  workerUrl: string;
  syncToken: string;
  autoSync: boolean;
}

export interface PendingConflict {
  cloud: Snapshot;
  etag: string;
  detectedAt: ISODateTime;
}

export interface SyncErrorInfo {
  code: string;
  message: string;
  at: ISODateTime;
}

/** IndexedDB kv: 'syncMeta' */
export interface SyncMeta {
  etag: string | null;
  cloudRevision: number | null;
  lastSyncedHash: string | null;
  lastSyncedAt: ISODateTime | null;
  dirty: boolean;
  pendingConflict: PendingConflict | null;
  lastError: SyncErrorInfo | null;
}

/** IndexedDB kv: 'devicePrefs' */
export interface DevicePrefs {
  currentClassId: ID | null;
  boardClassId: ID | null;
  lastRoute: string;
  lastLessonDate?: LocalDate;
}

/** IndexedDB backups 表记录（自动保留最近 10 份） */
export interface BackupRecord {
  id?: number;
  createdAt: ISODateTime;
  /** 例：manual / before-term-reset / before-import-json / before-archive-delete / before-cloud-overwrite */
  reason: string;
  label: string;
  snapshot: Snapshot;
}

// ---------------------------------------------------------------------------
// 同步引擎接口（清单 8.3；本地版只提供 unconfigured/noop 实现）
// ---------------------------------------------------------------------------

export type SyncState =
  | 'unconfigured'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'dirty'
  | 'offline'
  | 'conflict'
  | 'error';

export type SyncTrigger = 'start' | 'focus' | 'online' | 'poll' | 'after-edit' | 'manual' | 'after-config';

export type SyncOutcome = 'noop' | 'pulled' | 'pushed' | 'conflict' | 'offline' | 'error' | 'unconfigured';

export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: string | null;
  error?: { code: string; message: string };
  pendingConflict: boolean;
}

export interface SyncEngine {
  init(): Promise<void>;
  check(trigger: SyncTrigger): Promise<SyncOutcome>;
  pushLocal(): Promise<SyncOutcome>;
  resolveConflict(choice: 'cloud' | 'local' | 'later'): Promise<SyncOutcome>;
  getStatus(): SyncStatus;
  subscribe(listener: () => void): () => void;
}

// ---------------------------------------------------------------------------
// 宠物素材包（每只 8 阶段：index 0..7 ↔ Lv.1..Lv.8）
// ---------------------------------------------------------------------------

export interface PetStage {
  /** 1..8，对应 Lv.1..Lv.8（每级一张图） */
  level: number;
  /** 例：Lv.1 …（素材包展示名） */
  label: string;
  /** 相对站点根的图片路径，例：pets/llama/level-1.webp */
  image: string;
}

export interface PetDefinition {
  id: string;
  name: string;
  emoji?: string;
  /** 占位背景色，例：#FDE8C8 */
  color?: string;
  /** 每只 8 阶段，按 level 1..8 升序（与 public/pets/pets.json 对齐） */
  stages: PetStage[];
}

export interface PetPack {
  version: number;
  pets: PetDefinition[];
}
