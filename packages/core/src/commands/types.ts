/**
 * 命令契约：`applyCommand(snapshot, command, ctx) → { snapshot, result }`
 *
 * - 所有命令都是纯函数：输入快照不被修改；成功返回新快照（结构克隆后修改），失败返回原快照；
 * - 时间（now）、设备（device）、ID 生成（newId(prefix)）全部由 ctx 注入，便于测试与回放；
 * - result.ok=false 时 snapshot 必为传入的原快照引用。
 */
import type {
  BatchEffect,
  ColumnPolicyKind,
  DeviceRef,
  DisplayNameMode,
  ID,
  ImageLabel,
  ImageLabelValue,
  ImportSource,
  ISODateTime,
  LocalDate,
  RuleManual,
  Snapshot,
  TemplateColumn,
} from '../types';

export interface CommandContext {
  now: ISODateTime;
  device: DeviceRef;
  newId: (prefix: string) => ID;
}

export type CommandErrorCode =
  | 'INVALID'
  | 'NOT_FOUND'
  | 'DUPLICATE'
  | 'BATCH_NOT_FOUND'
  | 'BATCH_SUPERSEDED'
  | 'BATCH_UNDONE'
  | 'UNKNOWN_COMMAND';

export interface CommandFailure {
  ok: false;
  code: CommandErrorCode;
  message: string;
}

export interface CommandSuccess<D = unknown> {
  ok: true;
  data: D;
  /** true = 命令成功但快照无任何变化（如：导入内容未变化被跳过），调用方不应标脏/改写快照 */
  nochange?: boolean;
}

export type CommandOutcome<D = unknown> = CommandSuccess<D> | CommandFailure;

export interface ApplyResult<D = unknown> {
  snapshot: Snapshot;
  result: CommandOutcome<D>;
}

// ---------------------------------------------------------------------------
// 班级
// ---------------------------------------------------------------------------

export interface ClassAddCommand {
  type: 'class.add';
  name: string;
}
export interface ClassRenameCommand {
  type: 'class.rename';
  classId: ID;
  name: string;
}
export interface ClassDeleteCommand {
  type: 'class.delete';
  classId: ID;
}

// ---------------------------------------------------------------------------
// 学生
// ---------------------------------------------------------------------------

export interface StudentInput {
  englishName: string;
  chineseName?: string;
  studentNo?: string;
  petId?: string;
}

export interface StudentAddCommand extends StudentInput {
  type: 'student.add';
  classId: ID;
}
export interface StudentBulkAddCommand {
  type: 'student.bulkAdd';
  classId: ID;
  items: StudentInput[];
}
export interface StudentUpdatePatch {
  englishName?: string;
  /** null 或 '' 表示清空 */
  chineseName?: string | null;
  studentNo?: string | null;
  petId?: string;
}
export interface StudentUpdateCommand {
  type: 'student.update';
  studentId: ID;
  patch: StudentUpdatePatch;
}
export interface StudentMoveCommand {
  type: 'student.move';
  studentId: ID;
  /** 目标班级；省略表示班内调整 */
  classId?: ID;
  /** 目标班内在读学生中的 0 起始位置索引；省略表示追加到末尾（跨班移动时默认追加到末尾） */
  sortOrder?: number;
}
export interface StudentDeleteCommand {
  type: 'student.delete';
  studentId: ID;
}
export interface StudentRestoreCommand {
  type: 'student.restore';
  studentId: ID;
}
export interface StudentReorderCommand {
  type: 'student.reorder';
  classId: ID;
  /** 必须恰好是本班全部在读学生 id 的一个排列 */
  orderedIds: ID[];
}
export interface StudentAssignPetCommand {
  type: 'student.assignPet';
  /** 单个更换 / 批量随机分配都由调用方解析成显式名单 */
  assignments: { studentId: ID; petId: string }[];
}

// ---------------------------------------------------------------------------
// 规则
// ---------------------------------------------------------------------------

/** 通用规则库新增输入（scope 只能为 all；省略时按 all） */
export interface RuleAddInput {
  id?: ID;
  name: string;
  aliases?: string[];
  category: string;
  scope?: 'all' | ID;
  manual: RuleManual | null;
  autoImport?: boolean;
  sortOrder?: number;
}
export interface RuleAddCommand {
  type: 'rule.add';
  rule: RuleAddInput;
}
export interface RuleUpdatePatch {
  name?: string;
  aliases?: string[];
  category?: string;
  scope?: 'all' | ID;
  manual?: RuleManual | null;
  autoImport?: boolean;
  /** @deprecated 停用已取消；传入会返回 INVALID，仅保留类型兼容旧前端 */
  archived?: boolean;
  sortOrder?: number;
}
export interface RuleUpdateCommand {
  type: 'rule.update';
  ruleId: ID;
  patch: RuleUpdatePatch;
}
export interface RuleDeleteCommand {
  type: 'rule.delete';
  ruleId: ID;
}
export interface RuleReorderCommand {
  type: 'rule.reorder';
  orderedIds: ID[];
}
export interface RuleResetDefaultsCommand {
  type: 'rule.resetDefaults';
}

// ---- 班级独立规则库（从通用规则库选用副本） ----

export interface ClassRuleAddCommand {
  type: 'classRule.add';
  classId: ID;
  /** 通用规则库中的规则 id */
  libraryRuleId: ID;
  /** 可选指定新班级规则 id；缺省用 ctx.newId('rule') */
  id?: ID;
}
export interface ClassRuleUpdatePatch {
  name?: string;
  aliases?: string[];
  category?: string;
  manual?: RuleManual | null;
  autoImport?: boolean;
  sortOrder?: number;
}
export interface ClassRuleUpdateCommand {
  type: 'classRule.update';
  ruleId: ID;
  patch: ClassRuleUpdatePatch;
}
export interface ClassRuleRemoveCommand {
  type: 'classRule.remove';
  ruleId: ID;
}
export interface ClassRuleReorderCommand {
  type: 'classRule.reorder';
  classId: ID;
  orderedIds: ID[];
}

// ---------------------------------------------------------------------------
// 计分 / 撤回
// ---------------------------------------------------------------------------

export interface ScoreManualCommand {
  type: 'score.manual';
  ruleId: ID;
  studentIds: ID[];
}
export interface ScoreCustomCommand {
  type: 'score.custom';
  /** 整数 −50..+50（不含 0） */
  points: number;
  reason?: string;
  studentIds: ID[];
}
/** 批量自定义分值（粘贴导入）：每名学生一个不同的整数分值，一次原子写入一个 manual 批次 */
export interface ScoreBatchItem {
  studentId: ID;
  /** 整数 −50..+50（不含 0） */
  points: number;
}
export interface ScoreBatchCommand {
  type: 'score.batch';
  items: ScoreBatchItem[];
  /** 课次 / 备注（如「第 3 课」「批量加分」），1–100 字符，写入批次标题与效果原因 */
  label: string;
  /** 上课日期 YYYY-MM-DD；缺省取 ctx.now 的 UTC 日期 */
  date?: LocalDate;
}
export interface BatchUndoCommand {
  type: 'batch.undo';
  batchId: ID;
}

// ---------------------------------------------------------------------------
// 导入（import.apply）计划：由解析层（C）生成，核心负责原子落账
// ---------------------------------------------------------------------------

export interface ImportPlanNewStudent {
  /** 本次导入内引用该新生的临时键；缺省使用规范化英文名（小写） */
  key?: string;
  englishName: string;
  chineseName?: string;
  studentNo?: string;
  petId: string;
}

export interface ImportPlanRow {
  /** 已存在（在读）学生 id；与 newStudentKey 二选一 */
  studentId?: ID;
  /** 引用 plan.newStudents 中新增学生的 key；与 studentId 二选一 */
  newStudentKey?: string;
  /** 表中原始姓名（展示/追溯） */
  rawName: string;
  /** 本次全量效果（非差值；更正差值由核心按 oldTotals vs newTotals 计算） */
  effects: BatchEffect[];
}

export interface ImportPlanTemplate {
  /** 提供且已存在 → 更新；缺省/不存在 → 新建 */
  id?: ID;
  name: string;
  classId: ID | null;
  columns: TemplateColumn[];
}

export interface ImportPlan {
  classId: ID;
  source: ImportSource;
  rows: ImportPlanRow[];
  /** 本次导入中选择「新增为本班学生」的名单（原子创建） */
  newStudents?: ImportPlanNewStudent[];
  /** 可选的列策略记忆保存（老师手工覆盖过的列） */
  template?: ImportPlanTemplate;
  /** 可选的图片哈希语义标注 */
  imageLabels?: ImageLabel[];
}
export interface ImportApplyCommand {
  type: 'import.apply';
  plan: ImportPlan;
}

// ---------------------------------------------------------------------------
// 模板 / 图片标签
// ---------------------------------------------------------------------------

export interface TemplateSaveInput {
  /** 提供且已存在 → 更新；缺省/不存在 → 新建 */
  id?: ID;
  name: string;
  classId: ID | null;
  columns: TemplateColumn[];
}
export interface TemplateSaveCommand {
  type: 'template.save';
  template: TemplateSaveInput;
}
export interface TemplateDeleteCommand {
  type: 'template.delete';
  templateId: ID;
}
export interface ImageLabelCommand {
  type: 'image.label';
  hash: string;
  label: ImageLabelValue;
  note?: string;
}

// ---------------------------------------------------------------------------
// 学期 / 归档 / 设置
// ---------------------------------------------------------------------------

export interface TermStartNewCommand {
  type: 'term.startNew';
  name: string;
  /** 新学期开始日期（YYYY-MM-DD）；缺省取 ctx.now 的 UTC 日期 */
  startedAt?: LocalDate;
}
export interface ArchiveDeleteCommand {
  type: 'archive.delete';
  archiveId: ID;
}
export interface SettingsPatch {
  displayNameMode?: DisplayNameMode;
  levelThresholds?: number[];
  board?: { pollSeconds?: number; pinHash?: string | null; pinSalt?: string | null };
  importScoring?: {
    dictationNotQualifiedBelow?: number;
    latenessOncePerLesson?: boolean;
    notDoneStacksPerItem?: boolean;
  };
  /** 当前学期信息（改名 / 改开始日期） */
  term?: { name?: string; startedAt?: LocalDate };
}
export interface SettingsUpdateCommand {
  type: 'settings.update';
  patch: SettingsPatch;
}

// ---------------------------------------------------------------------------
// 命令联合类型
// ---------------------------------------------------------------------------

export type Command =
  | ClassAddCommand
  | ClassRenameCommand
  | ClassDeleteCommand
  | StudentAddCommand
  | StudentBulkAddCommand
  | StudentUpdateCommand
  | StudentMoveCommand
  | StudentDeleteCommand
  | StudentRestoreCommand
  | StudentReorderCommand
  | StudentAssignPetCommand
  | RuleAddCommand
  | RuleUpdateCommand
  | RuleDeleteCommand
  | RuleReorderCommand
  | RuleResetDefaultsCommand
  | ClassRuleAddCommand
  | ClassRuleUpdateCommand
  | ClassRuleRemoveCommand
  | ClassRuleReorderCommand
  | ScoreManualCommand
  | ScoreCustomCommand
  | ScoreBatchCommand
  | BatchUndoCommand
  | ImportApplyCommand
  | TemplateSaveCommand
  | TemplateDeleteCommand
  | ImageLabelCommand
  | TermStartNewCommand
  | ArchiveDeleteCommand
  | SettingsUpdateCommand;

export type CommandType = Command['type'];

// ---------------------------------------------------------------------------
// 各命令成功返回的数据
// ---------------------------------------------------------------------------

export interface ClassData {
  classId: ID;
}
export interface ClassDeleteData {
  classId: ID;
  /** true = 有学生：班级归档 + 学生软删；false = 空班级物理删除 */
  archived: boolean;
  softDeletedStudentIds: ID[];
}
export interface StudentData {
  studentId: ID;
}
export interface StudentBulkAddData {
  studentIds: ID[];
}
export interface StudentMoveData {
  studentId: ID;
  classId: ID;
}
export interface StudentDeleteData {
  studentId: ID;
  /** true = 无任何批次记录，已彻底删除；false = 软删除 */
  hardDeleted: boolean;
}
export interface StudentAssignPetData {
  updated: number;
}
export interface RuleData {
  ruleId: ID;
}
export interface RuleDeleteData {
  ruleId: ID;
  /** @deprecated 停用已取消，恒为 false（真正物理删除）；保留字段兼容旧前端 */
  archived: false;
  /** 因来源通用规则被删除而同步移除的班级规则 id */
  removedClassRuleIds: ID[];
  /** 受影响班级 id（去重） */
  affectedClassIds: ID[];
}
export interface RuleResetData {
  removedCustom: number;
  /** @deprecated 停用已取消，恒为 0；保留字段兼容旧前端 */
  archivedCustom: number;
  /** 因来源自定义规则被清除而同步移除的班级规则数 */
  removedClassRules: number;
  /** 重置后 snapshot.rules 总条数（通用库 + 班级库） */
  total: number;
}
export interface ClassRuleData {
  ruleId: ID;
  classId: ID;
  sourceRuleId: ID;
}
export interface ClassRuleRemoveData {
  ruleId: ID;
  classId: ID;
}
export interface ClassRuleReorderData {
  ruleIds: ID[];
}
export interface ScoreData {
  batchId: ID;
  batchTitle: string;
  studentIds: ID[];
  /** 所有学生请求变化之和 */
  requestedDelta: number;
  /** 所有学生实际变化之和（考虑 0 下限截断） */
  appliedDelta: number;
  /** 被 0 下限截断的学生数 */
  trimmedCount: number;
}
export interface BatchUndoData {
  batchId: ID;
  /** 净恢复的成长值总量（= Σ −appliedDelta） */
  restored: number;
  restoredStudentIds: ID[];
  /** 撤回更正批次后恢复为 active 的原批次 id */
  reactivatedBatchId?: ID;
}
export type ImportApplyOutcome = 'imported' | 'corrected' | 'unchanged';
export interface ImportApplyData {
  outcome: ImportApplyOutcome;
  batchId?: ID;
  /** 被更正（转 superseded）的原批次 id */
  supersededBatchId?: ID;
  newStudentIds?: ID[];
  studentCount?: number;
  requestedDelta?: number;
  appliedDelta?: number;
  templateId?: ID;
}
export interface TemplateData {
  templateId: ID;
}
export interface ImageLabelData {
  hash: string;
}
export interface TermStartNewData {
  archiveId: ID;
  termId: ID;
  archivedBatchCount: number;
  resetStudentCount: number;
}
export interface ArchiveDeleteData {
  archiveId: ID;
}
export interface SettingsUpdateData {
  /** 已更新的分区名，例：['levelThresholds', 'board'] */
  changed: string[];
}
export interface ColumnPolicyOption {
  value: ColumnPolicyKind;
  label: string;
}
