/**
 * 反馈表导入向导（T2.5，清单 9.5）：5 步完成解析 → 名单确认 → 列策略 → 预览确认 → 完成。
 *
 * 路由集成：默认导出 ImportPage；集成阶段在 apps/web/src/app/routes.tsx 的 /import 路由使用 <ImportPage />。
 * 依赖：
 *   - 解析：src/lib/xlsx（parseWorkbook / parseSheet）
 *   - 计划：src/features/import/plan.ts（buildImportPlan / resolveColumnPolicies / buildTemplateColumns）
 *   - 落账：useAppStore.dispatch({ type: 'import.apply', plan })
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  History,
  Info,
  ListChecks,
  MonitorPlay,
  RotateCcw,
  Sparkles,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import {
  COLUMN_POLICY_KINDS,
  COLUMN_POLICY_LABELS,
  IMAGE_LABEL_TEXT,
  IMAGE_LABEL_VALUES,
  MAX_IMPORT_FILE_BYTES,
  policyLabel,
  type ColumnPolicyKind,
  type ImageLabelValue,
  type ImportApplyData,
  type ImportPlan,
  type ImportPlanTemplate,
  type TemplateColumn,
} from '@class-pets/core';
import {
  parseSheet,
  parseWorkbook,
  type ParsedImageRef,
  type ParsedSheet,
  type ParsedWorkbook,
  type ParseSheetOptions,
  type SheetSummary,
} from '../../lib/xlsx';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { activeClasses, activeStudents, resolveCurrentClassId } from '../../store/selectors';
import { formatLocalDate } from '../../lib/context';
import { signedText } from '../../lib/format';
import { DEMO_CLASS_NAME, DEMO_ROSTER, ensureDemoClass } from '../demo/demoClass';
import PasteImportPanel from './PasteImportPanel';
import {
  buildImportPlan,
  resolveColumnPolicies,
  type ImportPlanResult,
  type PreviewStudentRow,
  type UnmatchedDecision,
} from './plan';
import './import.css';

// ---------------------------------------------------------------------------
// 常量与小组件
// ---------------------------------------------------------------------------
interface PetOption {
  id: string;
  name: string;
  emoji: string;
}

const FALLBACK_PETS: PetOption[] = [
  { id: 'llama', name: '羊驼', emoji: '🦙' },
  { id: 'panda', name: '熊猫', emoji: '🐼' },
  { id: 'koel-duck', name: '柯尔鸭', emoji: '🦆' },
  { id: 'border-collie', name: '边牧', emoji: '🐕' },
  { id: 'westie', name: '西高地犬', emoji: '🐶' },
  { id: 'parrot', name: '虎皮鹦鹉', emoji: '🦜' },
  { id: 'silver-cat', name: '银渐层', emoji: '🐈' },
  { id: 'rabbit', name: '小白兔', emoji: '🐰' },
  { id: 'lamb', name: '小羊羔', emoji: '🐑' },
  { id: 'pig', name: '小猪仔', emoji: '🐷' },
  { id: 'poodle', name: '泰迪', emoji: '🐩' },
  { id: 'corgi', name: '柯基', emoji: '🐶' },
];

const STEP_LABELS = ['选择班级与文件', '识别与名单', '列与规则', '预览确认', '完成'] as const;
type Step = 1 | 2 | 3 | 4 | 5;

const IGNORED_REASON_LABEL: Record<string, string> = {
  name: '主名称列',
  chinese_name: '中文名',
  seq: '序号',
  duplicate_name: '重复英文名',
  stats: '统计/辅助列',
  empty: '空列',
  manual: '手动忽略',
  before_table: '表外列',
};

interface ManualDraft {
  nameColumn: string;
  headerRow: string;
  itemRow: string;
  dataStartRow: string;
  dataEndRow: string;
  ignoredColumns: string;
}

const EMPTY_MANUAL_DRAFT: ManualDraft = {
  nameColumn: '',
  headerRow: '',
  itemRow: '',
  dataStartRow: '',
  dataEndRow: '',
  ignoredColumns: '',
};

interface CompletionInfo {
  outcome: 'imported' | 'corrected';
  batchId: string | null;
  supersededBatchId: string | null;
  lessonNo: number;
  className: string;
  lessonDate: string | null;
  studentCount: number;
  newStudentCount: number;
  requestedDelta: number;
  appliedDelta: number;
  levelUp: number;
  levelDown: number;
  trimmedCount: number;
}

function flatTitle(text: string): string {
  return text.replace(/\r?\n/g, ' / ');
}

function flatHeader(text: string): string {
  return text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

function policyLabelOf(kind: ColumnPolicyKind): string {
  return COLUMN_POLICY_LABELS[kind] ?? policyLabel(kind);
}

function oralColorText(row: PreviewStudentRow): string[] {
  const out: string[] = [];
  for (const cell of row.cells) {
    if (cell.policy !== 'oral_days' || !cell.oral) continue;
    const rawText = cell.raw === null || cell.raw === '' ? '空白' : String(cell.raw);
    if (cell.oral.color === 'red') out.push(`口语 ${rawText} 天 · 红色（${cell.oral.source === 'static' ? '静态填充' : '条件格式'}）→ 打卡未达标 −1`);
    else if (cell.oral.color === 'green') out.push(`口语 ${rawText} 天 · 绿色（${cell.oral.source === 'static' ? '静态填充' : '条件格式'}）→ 打卡全勤 +2`);
    else if (rawText !== '空白' && rawText !== '/' && rawText !== '—') out.push(`口语 ${rawText} 天 · 无色 → 按数值判定`);
  }
  return out;
}

function pickDefaultPet(key: string, pets: PetOption[]): string {
  const pool = pets.length > 0 ? pets : FALLBACK_PETS;
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (pool[h % pool.length] as PetOption).id;
}

function buildCompletionFromResult(
  data: ImportApplyData,
  planResult: ImportPlanResult,
  info: { lessonNo: number; className: string; lessonDate: string | null },
): CompletionInfo {
  return {
    outcome: data.outcome === 'corrected' ? 'corrected' : 'imported',
    batchId: data.batchId ?? null,
    supersededBatchId: data.supersededBatchId ?? null,
    lessonNo: info.lessonNo,
    className: info.className,
    lessonDate: info.lessonDate,
    studentCount: data.studentCount ?? planResult.classTotals.studentCount,
    newStudentCount: data.newStudentIds?.length ?? planResult.classTotals.newStudentCount,
    requestedDelta: data.requestedDelta ?? planResult.classTotals.requestedDelta,
    appliedDelta: data.appliedDelta ?? planResult.classTotals.appliedDelta,
    levelUp: planResult.classTotals.levelUp,
    levelDown: planResult.classTotals.levelDown,
    trimmedCount: planResult.classTotals.trimmedCount,
  };
}

// ---------------------------------------------------------------------------
// 高级：反馈表明细导入向导（原 /import 主页面向后兼容保留；现由 ImportPage 作为次级标签嵌入）
// ---------------------------------------------------------------------------
export function FeedbackImportWizard({ embedded = false }: { embedded?: boolean }) {
  const snapshot = useAppStore((s) => s.snapshot);
  const devicePrefs = useAppStore((s) => s.devicePrefs);
  const dispatch = useAppStore((s) => s.dispatch);
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const { showToast } = useToast();
  const navigate = useNavigate();

  // ---- 宠物素材列表（失败时用内置兜底） ----
  const [pets, setPets] = useState<PetOption[]>(FALLBACK_PETS);
  useEffect(() => {
    let alive = true;
    void fetch(`${import.meta.env.BASE_URL}pets/pets.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('pets.json 加载失败'))))
      .then((json: unknown) => {
        if (!alive) return;
        const list = (json as { pets?: { id?: unknown; name?: unknown; emoji?: unknown }[] }).pets;
        if (!Array.isArray(list) || list.length === 0) return;
        const mapped: PetOption[] = [];
        for (const item of list) {
          if (typeof item.id !== 'string' || typeof item.name !== 'string') continue;
          mapped.push({ id: item.id, name: item.name, emoji: typeof item.emoji === 'string' ? item.emoji : '🐾' });
        }
        if (mapped.length > 0) setPets(mapped);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const classes = useMemo(() => (snapshot ? activeClasses(snapshot) : []), [snapshot]);

  // ---- 向导状态 ----
  const [step, setStep] = useState<Step>(1);
  const [classId, setClassId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedSheet | null>(null);
  const [parseBusy, setParseBusy] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadSeqRef = useRef(0);
  const parseSeqRef = useRef(0);

  const [includeHidden, setIncludeHidden] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDraft, setManualDraft] = useState<ManualDraft>(EMPTY_MANUAL_DRAFT);
  const [manualOptions, setManualOptions] = useState<ParseSheetOptions>({});
  const [manualError, setManualError] = useState<string | null>(null);

  const [lessonNoInput, setLessonNoInput] = useState('');
  const [lessonDate, setLessonDate] = useState(() => formatLocalDate());

  const [decisions, setDecisions] = useState<Record<string, UnmatchedDecision>>({});
  const [policyOverrides, setPolicyOverrides] = useState<Record<string, ColumnPolicyKind>>({});
  const [imageLabelDecisions, setImageLabelDecisions] = useState<Record<string, ImageLabelValue>>({});
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');

  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completion, setCompletion] = useState<CompletionInfo | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  // 默认班级：偏好里的班级仍可用则用之，否则第一个未归档班级
  useEffect(() => {
    if (!snapshot) return;
    setClassId((prev) => {
      if (prev !== null && classes.some((c) => c.id === prev)) return prev;
      return resolveCurrentClassId(snapshot, devicePrefs) ?? classes[0]?.id ?? null;
    });
  }, [snapshot, classes, devicePrefs]);

  const selectedClass = useMemo(() => classes.find((c) => c.id === classId) ?? null, [classes, classId]);

  // ---- 解析 effect：sheet / includeHidden / 手动覆盖变化时重新解析 ----
  useEffect(() => {
    if (!workbook || selectedSheet === null) {
      setParsed(null);
      setParseBusy(false);
      return;
    }
    const seq = parseSeqRef.current + 1;
    parseSeqRef.current = seq;
    setParseBusy(true);
    parseSheet(workbook, selectedSheet, { ...manualOptions, includeHidden })
      .then((result) => {
        if (parseSeqRef.current !== seq) return;
        setParsed(result);
        setParseBusy(false);
      })
      .catch((error: unknown) => {
        if (parseSeqRef.current !== seq) return;
        setParseBusy(false);
        setParsed(null);
        const msg = error instanceof Error ? error.message : String(error);
        setUploadError(`解析工作表「${selectedSheet}」失败：${msg}`);
      });
  }, [workbook, selectedSheet, includeHidden, manualOptions]);

  // ---- 上传与 sheet 选择 ----
  const resetSheetState = useCallback((summary: SheetSummary | null) => {
    setIncludeHidden(false);
    setManualOpen(false);
    setManualDraft(EMPTY_MANUAL_DRAFT);
    setManualOptions({});
    setManualError(null);
    setDecisions({});
    setPolicyOverrides({});
    setImageLabelDecisions({});
    setSaveTemplate(false);
    setTemplateName('');
    setExpandedRows({});
    setSubmitError(null);
    setCompletion(null);
    setLessonDate(formatLocalDate());
    setLessonNoInput(summary && summary.lessonNo !== null ? String(summary.lessonNo) : '');
  }, []);

  const activateSheet = useCallback(
    (wb: ParsedWorkbook, sheetName: string) => {
      const summary = wb.sheets.find((s) => s.sheetName === sheetName) ?? null;
      resetSheetState(summary);
      setSelectedSheet(sheetName);
    },
    [resetSheetState],
  );

  const handleFile = useCallback(
    async (file: File) => {
      const seq = uploadSeqRef.current + 1;
      uploadSeqRef.current = seq;
      setUploadError(null);
      setSubmitError(null);
      setCompletion(null);
      setWorkbook(null);
      setSelectedSheet(null);
      setParsed(null);
      setFileName(null);
      setStep(1);

      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.xlsx')) {
        setUploadError('只支持 .xlsx 文件（请上传从 Excel / WPS 另存为的 .xlsx 工作簿）');
        return;
      }
      if (file.size === 0) {
        setUploadError('文件为空，请重新选择');
        return;
      }
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        setUploadError(`文件超过 ${(MAX_IMPORT_FILE_BYTES / 1024 / 1024).toFixed(0)} MB 上限，请裁剪到单课表后再上传`);
        return;
      }
      setParsingFile(true);
      try {
        const buffer = await file.arrayBuffer();
        const wb = await parseWorkbook(buffer, file.name);
        if (uploadSeqRef.current !== seq) return;
        setWorkbook(wb);
        setFileName(file.name);
        if (wb.candidates.length === 1) {
          activateSheet(wb, wb.candidates[0]!.sheetName);
        } else {
          setSelectedSheet(null);
          resetSheetState(null);
        }
      } catch (error: unknown) {
        if (uploadSeqRef.current !== seq) return;
        setUploadError(`解析失败：${error instanceof Error ? error.message : String(error)}`);
      } finally {
        if (uploadSeqRef.current === seq) setParsingFile(false);
      }
    },
    [activateSheet, resetSheetState],
  );

  const onFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void handleFile(file);
    // 允许重复选择同一个文件时再次触发 change
    event.target.value = '';
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  // ---- 课次 / 计划 memo ----
  const lessonNoNum = useMemo(() => {
    const t = lessonNoInput.trim();
    if (!/^\d+$/.test(t)) return null;
    const n = Number(t);
    return Number.isInteger(n) ? n : null;
  }, [lessonNoInput]);

  const activeStudentsOfClass = useMemo(
    () => (snapshot && classId ? activeStudents(snapshot, classId) : []),
    [snapshot, classId],
  );

  const existingClassTemplate = useMemo(() => {
    if (!snapshot || !classId) return null;
    const list = snapshot.templates.filter((t) => t.classId === classId);
    if (list.length === 0) return null;
    return list
      .slice()
      .sort((a, b) => {
        const ra = a.lastUsedAt || a.updatedAt;
        const rb = b.lastUsedAt || b.updatedAt;
        if (ra !== rb) return ra < rb ? 1 : -1;
        return a.id < b.id ? 1 : -1;
      })[0]!;
  }, [snapshot, classId]);

  const effectivePoliciesPreview = useMemo(() => {
    if (!parsed || !snapshot || !classId) return null;
    return resolveColumnPolicies(parsed, snapshot, classId, policyOverrides);
  }, [parsed, snapshot, classId, policyOverrides]);

  const templateColumnsToSave: TemplateColumn[] = useMemo(() => {
    if (!parsed || !effectivePoliciesPreview) return [];
    const changed: TemplateColumn[] = [];
    for (const col of parsed.columns) {
      const eff = effectivePoliciesPreview.columnPolicies[col.normalized] ?? col.policy;
      const touched = Object.prototype.hasOwnProperty.call(policyOverrides, col.normalized);
      if (eff !== col.policy || touched) {
        changed.push({ normalized: col.normalized, name: col.name, policy: eff });
      }
    }
    if (changed.length === 0) return [];
    const merged = new Map<string, TemplateColumn>();
    if (existingClassTemplate) {
      for (const col of existingClassTemplate.columns) merged.set(col.normalized, { ...col });
    }
    for (const col of changed) merged.set(col.normalized, col);
    return [...merged.values()];
  }, [parsed, effectivePoliciesPreview, existingClassTemplate, policyOverrides]);

  const templateToSave: ImportPlanTemplate | null = useMemo(() => {
    if (!saveTemplate || !classId || !parsed || templateColumnsToSave.length === 0) return null;
    const name = templateName.trim() || existingClassTemplate?.name || `${selectedClass?.name ?? '本班'} 列策略`;
    return {
      ...(existingClassTemplate ? { id: existingClassTemplate.id } : {}),
      name,
      classId,
      columns: templateColumnsToSave,
    };
  }, [saveTemplate, classId, parsed, templateColumnsToSave, templateName, existingClassTemplate, selectedClass]);

  const planResult: ImportPlanResult | null = useMemo(() => {
    if (!parsed || !snapshot || !classId) return null;
    return buildImportPlan(parsed, snapshot, {
      classId,
      lessonNo: lessonNoNum,
      lessonDate: lessonDate.trim() === '' ? null : lessonDate.trim(),
      includeHidden: parsed.includeHidden,
      decisions,
      columnPolicies: policyOverrides,
      imageLabelDecisions,
      saveTemplate: templateToSave,
    });
  }, [parsed, snapshot, classId, lessonNoNum, lessonDate, decisions, policyOverrides, imageLabelDecisions, templateToSave]);

  // 数据行内嵌图片（DISPIMG；真实三本无数据行图片，能力保留给未来模板）
  const dataImages = useMemo(() => {
    if (!parsed) return [] as { key: string; image: ParsedImageRef; rows: number[]; columns: string[] }[];
    const map = new Map<string, { key: string; image: ParsedImageRef; rows: Set<number>; columns: Set<string> }>();
    for (const row of parsed.rows) {
      for (const cell of row.cells) {
        if (!cell.image) continue;
        const image = cell.image;
        const key = image.hash ?? `unresolved:${image.id}`;
        let item = map.get(key);
        if (!item) {
          item = { key, image, rows: new Set<number>(), columns: new Set<string>() };
          map.set(key, item);
        }
        item.rows.add(row.row);
        item.columns.add(cell.columnName);
      }
    }
    return [...map.values()].map((x) => ({ key: x.key, image: x.image, rows: [...x.rows], columns: [...x.columns] }));
  }, [parsed]);

  const libraryLabelOf = (hash: string | null): ImageLabelValue | undefined => {
    if (hash === null || !snapshot) return undefined;
    return imageLabelDecisions[hash] ?? snapshot.imageLibrary.find((item) => item.hash === hash)?.label;
  };

  // 清理不在当前未匹配列表里的决策（切换 includeHidden / 重新解析后）
  useEffect(() => {
    if (!planResult) return;
    const keys = new Set(planResult.unmatched.map((u) => u.key));
    setDecisions((prev) => {
      let changed = false;
      const next: Record<string, UnmatchedDecision> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (keys.has(k)) next[k] = v;
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [planResult]);

  const lessonNoValid = lessonNoNum !== null && lessonNoNum >= 1 && lessonNoNum <= 999;

  // ---- 名单外决策更新 ----
  const setDecision = (key: string, decision: UnmatchedDecision) => {
    setDecisions((prev) => ({ ...prev, [key]: decision }));
  };

  const ignoreAllUnmatched = () => {
    if (!planResult) return;
    setDecisions((prev) => {
      const next = { ...prev };
      for (const item of planResult.unmatched) next[item.key] = { action: 'ignore' };
      return next;
    });
  };

  const matchCandidatesFor = (currentKey: string): { id: string; englishName: string; chineseName: string | null }[] => {
    const matchedIds = new Set((planResult?.matched ?? []).map((m) => m.studentId));
    const usedByOthers = new Set<string>();
    for (const [k, d] of Object.entries(decisions)) {
      if (k !== currentKey && d.action === 'match' && d.studentId !== '') usedByOthers.add(d.studentId);
    }
    return activeStudentsOfClass
      .filter((s) => !matchedIds.has(s.id) && !usedByOthers.has(s.id))
      .map((s) => ({ id: s.id, englishName: s.englishName, chineseName: s.chineseName ?? null }));
  };

  // ---- 手动调整 ----
  const applyManual = () => {
    setManualError(null);
    const opts: ParseSheetOptions = {};
    try {
      const parsePositiveInt = (label: string, raw: string): number | undefined => {
        const t = raw.trim();
        if (t === '') return undefined;
        if (!/^\d+$/.test(t) || Number(t) < 1) throw new Error(`${label}须为正整数`);
        return Number(t);
      };
      const nameColRaw = manualDraft.nameColumn.trim().toUpperCase();
      if (nameColRaw !== '') {
        if (!/^[A-Z]{1,3}$/.test(nameColRaw)) throw new Error('主名称列请填列字母（如 B、C）');
        opts.nameColumn = nameColRaw;
      }
      const headerRow = parsePositiveInt('名称表头行', manualDraft.headerRow);
      if (headerRow !== undefined) opts.headerRow = headerRow;
      const itemRow = parsePositiveInt('项目名行', manualDraft.itemRow);
      if (itemRow !== undefined) opts.itemRow = itemRow;
      const dataStartRow = parsePositiveInt('数据起始行', manualDraft.dataStartRow);
      if (dataStartRow !== undefined) opts.dataStartRow = dataStartRow;
      const dataEndRow = parsePositiveInt('数据结束行', manualDraft.dataEndRow);
      if (dataEndRow !== undefined) opts.dataEndRow = dataEndRow;
      if (opts.dataEndRow !== undefined && opts.dataStartRow !== undefined && opts.dataEndRow < opts.dataStartRow) {
        throw new Error('数据结束行不能小于数据起始行');
      }
      const ignoredRaw = manualDraft.ignoredColumns.trim();
      if (ignoredRaw !== '') {
        const parts = ignoredRaw
          .split(/[,，\s]+/)
          .map((x) => x.trim().toUpperCase())
          .filter((x) => x !== '');
        for (const p of parts) {
          if (!/^[A-Z]{1,3}$/.test(p)) throw new Error(`忽略列「${p}」不是有效的列字母`);
        }
        if (parts.length > 0) opts.ignoredColumns = parts;
      }
      setManualOptions(opts);
      showToast({ message: '已应用手动表头区域调整', tone: 'info' });
    } catch (error: unknown) {
      setManualError(error instanceof Error ? error.message : String(error));
    }
  };

  const resetManual = () => {
    setManualDraft(EMPTY_MANUAL_DRAFT);
    setManualOptions({});
    setManualError(null);
  };

  // ---- 继续导入 / 重置 ----
  const resetWizard = () => {
    uploadSeqRef.current += 1;
    parseSeqRef.current += 1;
    setStep(1);
    setFileName(null);
    setWorkbook(null);
    setSelectedSheet(null);
    setParsed(null);
    setParseBusy(false);
    setParsingFile(false);
    setUploadError(null);
    setDragging(false);
    setIncludeHidden(false);
    setManualOpen(false);
    setManualDraft(EMPTY_MANUAL_DRAFT);
    setManualOptions({});
    setManualError(null);
    setLessonNoInput('');
    setLessonDate(formatLocalDate());
    setDecisions({});
    setPolicyOverrides({});
    setImageLabelDecisions({});
    setSaveTemplate(false);
    setTemplateName('');
    setExpandedRows({});
    setSubmitting(false);
    setSubmitError(null);
    setCompletion(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ---- 演示班级（与总览页共用同一个 11 人脱敏演示班；已存在时自动复用并补齐名单） ----
  const handleLoadDemo = async () => {
    if (!snapshot) return;
    setDemoLoading(true);
    try {
      const result = await ensureDemoClass(pets.map((pet) => pet.id));
      if (!result.ok || result.classId === undefined) {
        showToast({ message: `准备演示班级失败：${result.message ?? '未知错误'}`, tone: 'error' });
        return;
      }
      setClassId(result.classId);
      const total = result.totalStudentCount ?? 0;
      const added = result.addedStudentCount ?? 0;
      showToast({
        message: result.createdClass
          ? `演示班级「${DEMO_CLASS_NAME}」已创建（${total} 名假名学生，对应黄金数据 +19），可上传 ruixue-l16-single.xlsx 体验完整导入`
          : added > 0
            ? `演示班级已存在，已补齐 ${added} 名学生（共 ${total} 人）并选中；可上传 ruixue-l16-single.xlsx 体验完整导入`
            : `演示班级已存在（${total} 名学生）并已选中；可上传 ruixue-l16-single.xlsx 体验完整导入`,
        tone: 'success',
        durationMs: 4500,
      });
    } finally {
      setDemoLoading(false);
    }
  };

  // ---- 确认导入 ----
  const handleConfirm = async () => {
    if (!planResult || !planResult.plan || planResult.blocking.length > 0 || planResult.outcome === 'unchanged') return;
    if (!classId || !lessonNoValid) return;
    const plan: ImportPlan = planResult.plan;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const outcome = await dispatch<ImportApplyData>({ type: 'import.apply', plan });
      if (!outcome.ok) {
        setSubmitError(outcome.message);
        showToast({ message: `导入失败：${outcome.message}`, tone: 'error' });
        return;
      }
      if (outcome.data.outcome === 'unchanged') {
        showToast({ message: '内容未变化，已跳过', tone: 'info' });
        return;
      }
      const info = buildCompletionFromResult(outcome.data, planResult, {
        lessonNo: lessonNoNum as number,
        className: selectedClass?.name ?? '当前班级',
        lessonDate: lessonDate.trim() === '' ? null : lessonDate.trim(),
      });
      setCompletion(info);
      setStep(5);
      showToast({
        message: info.outcome === 'corrected' ? `更正完成：${info.studentCount} 名学生，较上次 ${signedText(info.requestedDelta)}` : `导入完成：${info.studentCount} 名学生，合计 ${signedText(info.requestedDelta)}`,
        tone: 'success',
      });
      void updatePrefs({
        currentClassId: classId,
        ...(lessonDate.trim() !== '' ? { lastLessonDate: lessonDate.trim() } : {}),
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      setSubmitError(msg);
      showToast({ message: `导入失败：${msg}`, tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  // ---- 渲染 ----
  if (!snapshot) {
    return (
      <div className="imp-page">
        <div className="cp-card imp-loading">正在加载本地数据…</div>
      </div>
    );
  }

  const canGoStep2 =
    classId !== null && workbook !== null && selectedSheet !== null && parsed !== null && !parseBusy && !parsingFile && uploadError === null;
  const canGoStep3 =
    parsed !== null && lessonNoValid && !parseBusy && planResult !== null && !planResult.blocking.some((b) => b.code === 'LESSON_NO_REQUIRED' || b.code === 'NO_ROWS');
  const canGoStep4 = parsed !== null && !parseBusy && planResult !== null;
  const classHasNoStudents = classId !== null && activeStudentsOfClass.length === 0;

  return (
    <div className={`imp-page${embedded ? ' imp-embedded' : ''}`}>
      {!embedded ? (
        <div className="cp-page-header imp-header">
          <div>
            <div className="cp-eyebrow">
              <FileSpreadsheet size={14} aria-hidden="true" /> 反馈表导入
            </div>
            <h2>反馈表导入向导</h2>
            <p>上传单课 .xlsx，自动识别列策略、跳过隐藏行、读取口语颜色；确认后一次落账，同课再次导入自动按差值更正。</p>
          </div>
          <div className="imp-header-side">
            {classId ? (
              <span className="cp-badge cp-badge-info">
                <Users size={13} aria-hidden="true" /> {selectedClass?.name ?? '未选择班级'} · {activeStudentsOfClass.length} 人
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 步骤指示 */}
      <ol className="imp-steps" aria-label="导入步骤">
        {STEP_LABELS.map((label, idx) => {
          const n = (idx + 1) as Step;
          const state = step === n ? 'current' : step > n ? 'done' : 'todo';
          return (
            <li key={label} className={`imp-step is-${state}`} aria-current={step === n ? 'step' : undefined}>
              <span className="imp-step-num">{step > n ? <CheckCircle2 size={16} aria-hidden="true" /> : n}</span>
              <span className="imp-step-label">{label}</span>
            </li>
          );
        })}
      </ol>

      {/* 无班级引导 */}
      {classes.length === 0 ? (
        <div className="cp-card imp-empty">
          <div className="cp-empty-icon">
            <Users size={28} aria-hidden="true" />
          </div>
          <h3>还没有班级，先建一个班级吧</h3>
          <p>
            导入反馈表前需要有一个未归档班级和名单。你可以到「班级与学生」页新建班级，或一键载入演示班级（{DEMO_CLASS_NAME}：
            {DEMO_ROSTER.length} 名假名学生，与总览页「载入演示数据」是同一个班级，已存在时自动复用；随后上传 fixtures 中的
            ruixue-l16-single.xlsx 即可体验完整流程，黄金合计 +19）。
          </p>
          <div className="cp-empty-actions">
            <button type="button" className="cp-btn cp-btn-primary" onClick={() => navigate('/classes')}>
              <Users size={16} aria-hidden="true" /> 前往班级页
            </button>
            <button type="button" className="cp-btn cp-btn-secondary" onClick={() => void handleLoadDemo()} disabled={demoLoading}>
              <Sparkles size={16} aria-hidden="true" /> {demoLoading ? '正在创建…' : '一键载入演示班级'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 步骤 1 之外的顶部摘要条 */}
          {step > 1 && parsed ? (
            <div className="cp-card cp-card-compact imp-context">
              <div className="imp-context-item">
                <span className="imp-context-label">班级</span>
                <strong>{selectedClass?.name ?? '—'}</strong>
              </div>
              <div className="imp-context-item">
                <span className="imp-context-label">文件</span>
                <strong className="imp-ellipsis" title={fileName ?? ''}>{fileName ?? '—'}</strong>
              </div>
              <div className="imp-context-item">
                <span className="imp-context-label">Sheet</span>
                <strong>{selectedSheet ?? '—'}</strong>
              </div>
              <div className="imp-context-item">
                <span className="imp-context-label">课次</span>
                <strong>第 {lessonNoNum ?? '—'} 课{lessonDate ? ` · ${lessonDate}` : ''}</strong>
              </div>
              {parseBusy ? <span className="imp-busy"><span className="imp-spinner" aria-hidden="true" /> 正在重新解析…</span> : null}
            </div>
          ) : null}

          {/* ============ 步骤 1：选择班级与文件 ============ */}
          {step === 1 ? (
            <div className="imp-step-body">
              <section className="cp-card imp-card">
                <div className="imp-card-head">
                  <h3>1. 选择目标班级</h3>
                  <span className="imp-muted">导入的批次、名单匹配与更正判定都针对该班级当前学期</span>
                </div>
                <div className="imp-class-row">
                  <label className="imp-field imp-field-grow">
                    <span>目标班级</span>
                    <select
                      className="imp-input"
                      value={classId ?? ''}
                      onChange={(e) => {
                        const next = e.target.value === '' ? null : e.target.value;
                        setClassId(next);
                        if (next) void updatePrefs({ currentClassId: next });
                      }}
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}（{activeStudents(snapshot, c.id).length} 人）
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="imp-class-meta">
                    {selectedClass ? (
                      <>
                        <span className="imp-chip">当前学期：{snapshot.term.name}</span>
                        <span className={`imp-chip ${classHasNoStudents ? 'is-warn' : ''}`}>
                          {classHasNoStudents ? '该班暂无学生，可在第 2 步新增或先去班级页添加' : `${activeStudentsOfClass.length} 名在读学生`}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>
                {classHasNoStudents ? (
                  <div className="cp-banner cp-banner-info imp-inline-banner">
                    <Info size={16} aria-hidden="true" />
                    <div>
                      当前班级没有学生：你可以在第 2 步把名单外的名字选择「新增为本班学生」，或先前往{' '}
                      <button type="button" className="imp-link" onClick={() => navigate('/classes')}>班级与学生</button> 添加名单。
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="cp-card imp-card">
                <div className="imp-card-head">
                  <h3>2. 上传反馈表 .xlsx</h3>
                  <span className="imp-muted">只接受 .xlsx，≤ {Math.round(MAX_IMPORT_FILE_BYTES / 1024 / 1024)} MB；文件只在本机浏览器内解析，不会上传</span>
                </div>
                <div
                  className={`imp-drop ${dragging ? 'is-dragging' : ''} ${uploadError ? 'is-error' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  aria-label="点击或拖拽上传 .xlsx 文件"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="imp-file-input"
                    onChange={onFileInputChange}
                  />
                  <div className="imp-drop-icon">{parsingFile ? <span className="imp-spinner imp-spinner-lg" aria-hidden="true" /> : <Upload size={26} aria-hidden="true" />}</div>
                  <div className="imp-drop-text">
                    <strong>{parsingFile ? '正在读取并解析工作簿…' : fileName ? `已选择：${fileName}` : '点击选择，或把 .xlsx 拖到这里'}</strong>
                    <span>
                      {fileName && workbook
                        ? `共 ${workbook.sheets.length} 个 sheet，其中 ${workbook.candidates.length} 个可导入候选`
                        : '支持整本学期工作簿（多候选 sheet 里单选）或复制出来的单课表'}
                    </span>
                  </div>
                  {fileName ? (
                    <button
                      type="button"
                      className="cp-btn cp-btn-secondary cp-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        resetWizard();
                      }}
                    >
                      <RotateCcw size={14} aria-hidden="true" /> 重新选择
                    </button>
                  ) : null}
                </div>
                {uploadError ? (
                  <div className="cp-banner cp-banner-danger imp-inline-banner" role="alert">
                    <XCircle size={16} aria-hidden="true" />
                    <div>{uploadError}</div>
                  </div>
                ) : null}

                {workbook ? (
                  <div className="imp-sheet-area">
                    <div className="imp-subhead">
                      <h4>选择要导入的 sheet</h4>
                      <span className="imp-muted">
                        {workbook.candidates.length === 0
                          ? '没有自动候选（需要项目名行 + 至少 1 名学生行）；可在下方手动选择说明/模板页'
                          : workbook.candidates.length === 1
                            ? '只有 1 个候选，已自动选中'
                            : `发现 ${workbook.candidates.length} 个候选，请单选一个课次`}
                      </span>
                    </div>

                    {workbook.candidates.length > 0 ? (
                      <div className="imp-sheet-list" role="radiogroup" aria-label="候选工作表">
                        {workbook.candidates.map((s) => {
                          const active = selectedSheet === s.sheetName;
                          const existing = classId !== null && s.lessonNo !== null
                            ? snapshot.batches.find(
                                (b) =>
                                  b.classId === classId &&
                                  b.termId === snapshot.term.id &&
                                  b.status === 'active' &&
                                  (b.kind === 'import' || b.kind === 'correction') &&
                                  b.source?.lessonNo === s.lessonNo,
                              )
                            : undefined;
                          return (
                            <label key={s.sheetName} className={`imp-sheet ${active ? 'is-active' : ''}`}>
                              <input
                                type="radio"
                                name="import-sheet"
                                value={s.sheetName}
                                checked={active}
                                onChange={() => {
                                  if (workbook) activateSheet(workbook, s.sheetName);
                                }}
                              />
                              <span className="imp-sheet-tag">Sheet {s.sheetName}</span>
                              <span className="imp-sheet-main">
                                <span className="imp-sheet-title">{flatTitle(s.title) || '（无标题）'}</span>
                                <span className="imp-sheet-meta">
                                  {s.lessonNo !== null ? `解析课次：第 ${s.lessonNo} 课` : '课次：需手动填写'}
                                  {s.lessonNoConflict ? ` · 标题 Lesson${s.titleLessonNo} 与 sheet 名 ${s.sheetNameLessonNo} 不一致（以标题为准）` : ''}
                                  {' · '}可见 {s.rowCount} 行{s.hiddenCount > 0 ? ` · 隐藏 ${s.hiddenCount} 行` : ''}
                                </span>
                              </span>
                              {s.lessonNoConflict ? (
                                <span className="cp-badge cp-badge-warning">课次冲突</span>
                              ) : null}
                              {existing ? (
                                <span className="cp-badge cp-badge-info" title={`已有生效批次：${existing.title}`}>
                                  本课已有生效批次 · 再导入将按差值更正
                                </span>
                              ) : null}
                            </label>
                          );
                        })}
                      </div>
                    ) : null}

                    {workbook.sheets.some((s) => !s.isCandidate) ? (
                      <div className="imp-sheet-other">
                        <div className="imp-other-head">
                          <span>其他 sheet（默认不作为候选）</span>
                        </div>
                        <div className="imp-other-list">
                          {workbook.sheets
                            .filter((s) => !s.isCandidate)
                            .map((s) => (
                              <div key={s.sheetName} className={`imp-sheet-other-row ${selectedSheet === s.sheetName ? 'is-active' : ''}`}>
                                <span className="imp-sheet-tag is-muted">{s.sheetName}</span>
                                <span className="imp-sheet-main">
                                  <span className="imp-sheet-title">{flatTitle(s.title) || '（无标题）'}</span>
                                  <span className="imp-sheet-meta">
                                    {s.isTemplateLike ? '模板 / 说明页' : '缺少项目名行或学生数据行'}
                                    {' · '}可见 {s.rowCount} 行 · 隐藏 {s.hiddenCount} 行
                                    {s.lessonNo === null ? ' · 无课次，选择后需手动填写' : ''}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  className="cp-btn cp-btn-ghost cp-btn-sm"
                                  onClick={() => {
                                    if (workbook) activateSheet(workbook, s.sheetName);
                                  }}
                                >
                                  {selectedSheet === s.sheetName ? '已选择' : '手动选择此表'}
                                </button>
                              </div>
                            ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {workbook && selectedSheet !== null && parsed ? (
                  <div className="imp-selected-summary">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>
                      已选 Sheet「{selectedSheet}」：{flatTitle(parsed.title) || '（无标题）'} · 解析课次 {parsed.lessonNo ?? '待填写'} · 可见 {parsed.visibleCount} 人
                      {parsed.hiddenCount > 0 ? ` · 隐藏 ${parsed.hiddenCount} 人（${parsed.hiddenRows.map((r) => r.student).join('、')}）` : ''} · {parsed.columns.length} 个项目列
                      {parseBusy ? '（解析中…）' : ''}
                    </span>
                  </div>
                ) : null}
              </section>

              <div className="imp-footer-bar">
                <span className="imp-muted">下一步将确认课次、隐藏行与名单匹配</span>
                <button type="button" className="cp-btn cp-btn-primary" disabled={!canGoStep2 || parsed === null} onClick={() => setStep(2)}>
                  下一步：识别与名单 <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {/* ============ 步骤 2：识别与名单 ============ */}
          {step === 2 && parsed && planResult ? (
            <div className="imp-step-body">
              <section className="cp-card imp-card">
                <div className="imp-card-head">
                  <h3>识别结果</h3>
                  <span className="imp-muted">
                    自动定位标题 / 名称列 / 项目行；识别不准时可展开下方「手动调整表头区域」
                  </span>
                </div>
                <div className="imp-title-box">
                  <div className="imp-title-text">{parsed.title || '（未识别到标题）'}</div>
                  <div className="imp-title-meta">
                    <span className="imp-chip">Sheet：{parsed.sheetName}</span>
                    <span className="imp-chip">主名称列：{parsed.nameColumn ?? '—'}</span>
                    <span className="imp-chip">右侧重复英文名：{parsed.rightNameColumns.length > 0 ? parsed.rightNameColumns.join('、') : '无'}</span>
                    <span className="imp-chip">项目列：{parsed.columns.length} 列</span>
                    <span className="imp-chip">数据行：{parsed.dataStartRow ?? '—'}–{parsed.dataEndRow ?? '—'}</span>
                  </div>
                </div>

                <div className="imp-form-grid">
                  <label className="imp-field">
                    <span>
                      课次号 <em className="imp-req">*</em>
                    </span>
                    <input
                      className={`imp-input ${!lessonNoValid ? 'is-invalid' : ''}`}
                      type="number"
                      min={1}
                      max={999}
                      step={1}
                      inputMode="numeric"
                      value={lessonNoInput}
                      placeholder="1–999"
                      onChange={(e) => setLessonNoInput(e.target.value)}
                      aria-invalid={!lessonNoValid}
                    />
                    {!lessonNoValid ? (
                      <small className="imp-error-text">请填写 1–999 的整数课次号</small>
                    ) : (
                      <small className="imp-help">
                        {parsed.titleLessonNo === null && parsed.sheetNameLessonNo === null
                          ? '标题与 sheet 名都未含课次号，请手动填写'
                          : parsed.titleLessonNo === null
                            ? '标题无课次号，已按 sheet 名兜底，可修改'
                            : `来源：${parsed.lessonNoSource === 'title' ? '标题' : 'sheet 名'}${parsed.lessonNoConflict ? '（标题与 sheet 名不一致，以标题为准）' : ''}`}
                      </small>
                    )}
                  </label>
                  <label className="imp-field">
                    <span>上课日期（可空）</span>
                    <input className="imp-input" type="date" value={lessonDate} onChange={(e) => setLessonDate(e.target.value)} />
                    <small className="imp-help">默认今天；只用于批次来源记录，不影响计分</small>
                  </label>
                  <div className="imp-field">
                    <span>隐藏行</span>
                    <label className={`imp-check ${parsed.hiddenRows.length === 0 ? 'is-disabled' : ''}`}>
                      <input
                        type="checkbox"
                        checked={includeHidden}
                        disabled={parsed.hiddenRows.length === 0}
                        onChange={(e) => setIncludeHidden(e.target.checked)}
                      />
                      <span>
                        包含隐藏行参与计分（{parsed.hiddenRows.length} 人
                        {parsed.hiddenRows.length > 0 ? `：${parsed.hiddenRows.map((r) => `${r.student}（第${r.row}行）`).join('、')}` : ''}）
                      </span>
                    </label>
                    <small className="imp-help">
                      {parsed.hiddenRows.length === 0
                        ? '本表没有隐藏的学生行'
                        : includeHidden
                          ? '已包含隐藏行：隐藏学生也会计入本次导入/更正'
                          : '默认跳过隐藏行（缺勤/调课等不计分），勾选后重新解析并计入'}
                    </small>
                  </div>
                </div>

                {parsed.warnings.filter((w) => w.includes('Lessons') || w.includes('Lesson') || w.includes('课次')).length > 0 ? (
                  <div className="cp-banner cp-banner-warning imp-inline-banner">
                    <AlertTriangle size={16} aria-hidden="true" />
                    <div>
                      {parsed.warnings.filter((w) => w.includes('Lesson') || w.includes('课次')).map((w) => (
                        <div key={w}>{w}</div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {includeHidden && parsed.includeHidden ? (
                  <div className="cp-banner cp-banner-warning imp-inline-banner">
                    <AlertTriangle size={16} aria-hidden="true" />
                    <div>已勾选「包含隐藏行」：{parsed.hiddenRows.map((r) => r.student).join('、')} 将参与本次计分，不再列入隐藏跳过名单。</div>
                  </div>
                ) : null}

                <details
                  className="imp-manual"
                  open={manualOpen}
                  onToggle={(e) => setManualOpen((e.currentTarget as HTMLDetailsElement).open)}
                >
                  <summary>
                    <ChevronRight size={15} aria-hidden="true" className={manualOpen ? 'is-open' : ''} /> 识别有误？手动调整表头区域
                    {parsed.manualApplied ? <span className="cp-badge cp-badge-warning">已手动调整</span> : null}
                  </summary>
                  <div className="imp-manual-body">
                    <p className="imp-muted">
                      留空 = 自动识别。列填列字母（如 B、C）；行号从 1 开始；忽略列用逗号分隔（如 Q,R）。修改只影响本次导入。
                    </p>
                    <div className="imp-manual-grid">
                      <label className="imp-field">
                        <span>主名称列</span>
                        <input className="imp-input" value={manualDraft.nameColumn} placeholder={`自动：${parsed.nameColumn ?? '—'}`} onChange={(e) => setManualDraft((d) => ({ ...d, nameColumn: e.target.value }))} />
                      </label>
                      <label className="imp-field">
                        <span>名称表头行</span>
                        <input className="imp-input" inputMode="numeric" value={manualDraft.headerRow} placeholder={`自动：${parsed.headerRow ?? '—'}`} onChange={(e) => setManualDraft((d) => ({ ...d, headerRow: e.target.value }))} />
                      </label>
                      <label className="imp-field">
                        <span>项目名行</span>
                        <input className="imp-input" inputMode="numeric" value={manualDraft.itemRow} placeholder={`自动：${parsed.projectRow ?? '—'}`} onChange={(e) => setManualDraft((d) => ({ ...d, itemRow: e.target.value }))} />
                      </label>
                      <label className="imp-field">
                        <span>数据起始行</span>
                        <input className="imp-input" inputMode="numeric" value={manualDraft.dataStartRow} placeholder={`自动：${parsed.dataStartRow ?? '—'}`} onChange={(e) => setManualDraft((d) => ({ ...d, dataStartRow: e.target.value }))} />
                      </label>
                      <label className="imp-field">
                        <span>数据结束行</span>
                        <input className="imp-input" inputMode="numeric" value={manualDraft.dataEndRow} placeholder={`自动：${parsed.dataEndRow ?? '—'}`} onChange={(e) => setManualDraft((d) => ({ ...d, dataEndRow: e.target.value }))} />
                      </label>
                      <label className="imp-field">
                        <span>忽略列（字母，逗号分隔）</span>
                        <input className="imp-input" value={manualDraft.ignoredColumns} placeholder="如 Q,R" onChange={(e) => setManualDraft((d) => ({ ...d, ignoredColumns: e.target.value }))} />
                      </label>
                    </div>
                    {manualError ? <div className="imp-error-text">{manualError}</div> : null}
                    <div className="imp-manual-actions">
                      <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={applyManual}>
                        应用调整
                      </button>
                      <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={resetManual} disabled={parsed.manualApplied !== true && Object.values(manualDraft).every((v) => v === '')}>
                        <RotateCcw size={14} aria-hidden="true" /> 恢复自动识别
                      </button>
                    </div>
                  </div>
                </details>
              </section>

              <section className="cp-card imp-card">
                <div className="imp-card-head">
                  <h3>名单匹配</h3>
                  <span className="imp-muted">按规范化英文名（忽略大小写 / 多余空格）匹配当前班在读学生</span>
                </div>
                <div className="imp-stat-row">
                  <div className="imp-mini-stat">
                    <span>本班在读</span>
                    <strong>{activeStudentsOfClass.length}</strong>
                  </div>
                  <div className="imp-mini-stat">
                    <span>已匹配学生</span>
                    <strong>{planResult.matched.length}</strong>
                  </div>
                  <div className="imp-mini-stat is-warn">
                    <span>名单外名字</span>
                    <strong>{planResult.unmatched.length}</strong>
                  </div>
                  <div className="imp-mini-stat">
                    <span>本次参与计分</span>
                    <strong>{planResult.rows.length} 人</strong>
                  </div>
                  <div className="imp-mini-stat">
                    <span>隐藏跳过</span>
                    <strong>{planResult.hiddenSkipped.length} 人</strong>
                  </div>
                </div>

                {planResult.unmatched.length === 0 ? (
                  <div className="imp-ok-line">
                    <CheckCircle2 size={16} aria-hidden="true" /> 本表所有学生都能匹配到本班名单。
                  </div>
                ) : (
                  <>
                    <div className="imp-unmatched-head">
                      <div>
                        <h4>名单外名字（{planResult.unmatched.length} 个）</h4>
                        <p className="imp-muted">默认忽略（不计分）；可逐个改为新增为本班学生（需选宠物，默认随机）或匹配到已有学生。同一名字本次只创建一次。</p>
                      </div>
                      <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={ignoreAllUnmatched}>
                        一键全部忽略
                      </button>
                    </div>
                    <div className="imp-unmatched-list">
                      {planResult.unmatched.map((u) => {
                        const decision = decisions[u.key] ?? u.defaultDecision;
                        const candidates = matchCandidatesFor(u.key);
                        return (
                          <div key={u.key} className={`imp-unmatched-row is-${decision.action}`}>
                            <div className="imp-unmatched-who">
                              <strong>{u.name}</strong>
                              {u.chineseName ? <span className="imp-muted">（{u.chineseName}）</span> : null}
                              <div className="imp-unmatched-meta">
                                第 {u.rows.join('、')} 行 · 出现 {u.count} 次
                                {u.hiddenRows.length > 0 ? ` · 其中隐藏 ${u.hiddenRows.length} 行` : ''}
                              </div>
                            </div>
                            <div className="imp-unmatched-ctrl">
                              <label className="imp-field imp-field-inline">
                                <span className="imp-sr-only">处理方式</span>
                                <select
                                  className="imp-input imp-input-sm"
                                  value={decision.action}
                                  onChange={(e) => {
                                    const action = e.target.value;
                                    if (action === 'ignore') setDecision(u.key, { action: 'ignore' });
                                    else if (action === 'add') {
                                      setDecision(u.key, {
                                        action: 'add',
                                        petId: pickDefaultPet(u.key, pets),
                                        ...(u.chineseName ? { chineseName: u.chineseName } : {}),
                                      });
                                    } else {
                                      const first = candidates[0];
                                      setDecision(u.key, { action: 'match', studentId: first ? first.id : '' });
                                    }
                                  }}
                                  aria-label={`${u.name} 的处理方式`}
                                >
                                  <option value="ignore">忽略（不计分）</option>
                                  <option value="add">新增为本班学生</option>
                                  <option value="match">匹配到已有学生</option>
                                </select>
                              </label>
                              {decision.action === 'add' ? (
                                <label className="imp-field imp-field-inline">
                                  <span>宠物</span>
                                  <select
                                    className="imp-input imp-input-sm"
                                    value={decision.petId}
                                    onChange={(e) => setDecision(u.key, { ...decision, petId: e.target.value })}
                                    aria-label={`${u.name} 的宠物`}
                                  >
                                    {(pets.length > 0 ? pets : FALLBACK_PETS).map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.emoji} {p.name}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : null}
                              {decision.action === 'match' ? (
                                <label className="imp-field imp-field-inline">
                                  <span>匹配到</span>
                                  <select
                                    className="imp-input imp-input-sm"
                                    value={decision.studentId}
                                    onChange={(e) => setDecision(u.key, { action: 'match', studentId: e.target.value })}
                                    aria-label={`${u.name} 匹配到的学生`}
                                  >
                                    {candidates.length === 0 ? <option value="">（无可匹配学生）</option> : null}
                                    {candidates.map((s) => (
                                      <option key={s.id} value={s.id}>
                                        {s.englishName}
                                        {s.chineseName ? `（${s.chineseName}）` : ''}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              ) : null}
                              <span className={`imp-decision-tag is-${decision.action}`}>
                                {decision.action === 'ignore' ? '不计分' : decision.action === 'add' ? '将新建学生' : '映射到已有学生'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                {planResult.missingRoster.length > 0 ? (
                  <div className="imp-note-box">
                    <Info size={15} aria-hidden="true" />
                    <div>
                      <strong>名单内未出现（本课不变动，{planResult.missingRoster.length} 人）：</strong>
                      {planResult.missingRoster.map((s) => s.englishName).join('、')}
                    </div>
                  </div>
                ) : (
                  <div className="imp-note-box is-soft">
                    <Info size={15} aria-hidden="true" /> 名单内学生全部出现在本表中。
                  </div>
                )}
                {planResult.hiddenSkipped.length > 0 ? (
                  <div className="imp-note-box is-warn">
                    <AlertTriangle size={15} aria-hidden="true" />
                    <div>
                      <strong>隐藏行跳过（{planResult.hiddenSkipped.length} 人）：</strong>
                      {planResult.hiddenSkipped.join('、')}。如需计入，请勾选上方「包含隐藏行参与计分」。
                    </div>
                  </div>
                ) : null}
                {planResult.blocking.filter((b) => b.code !== 'LESSON_NO_REQUIRED' && b.code !== 'NO_ROWS').length > 0 ? (
                  <div className="cp-banner cp-banner-warning imp-inline-banner">
                    <AlertTriangle size={16} aria-hidden="true" />
                    <div>
                      {planResult.blocking
                        .filter((b) => b.code !== 'LESSON_NO_REQUIRED' && b.code !== 'NO_ROWS')
                        .slice(0, 4)
                        .map((b) => (
                          <div key={b.message}>{b.message}</div>
                        ))}
                    </div>
                  </div>
                ) : null}
              </section>

              <div className="imp-footer-bar">
                <button type="button" className="cp-btn cp-btn-secondary" onClick={() => setStep(1)}>
                  <ArrowLeft size={16} aria-hidden="true" /> 上一步
                </button>
                <div className="imp-footer-right">
                  {!lessonNoValid ? <span className="imp-error-text">请先填写有效课次号</span> : null}
                  {lessonNoValid && planResult.blocking.some((b) => b.code === 'NO_ROWS') ? (
                    <span className="imp-error-text">没有可计分的学生行</span>
                  ) : null}
                  <button type="button" className="cp-btn cp-btn-primary" disabled={!canGoStep3} onClick={() => setStep(3)}>
                    下一步：列与规则 <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* ============ 步骤 3：列与规则 ============ */}
          {step === 3 && parsed && planResult && effectivePoliciesPreview ? (
            <div className="imp-step-body">
              <section className="cp-card imp-card">
                <div className="imp-card-head">
                  <h3>列策略（共 {parsed.columns.length} 个项目列）</h3>
                  <span className="imp-muted">自动识别按清单 6.3 规则；可逐列覆盖为其他策略或忽略。列增删/移动不影响识别。</span>
                </div>

                {planResult.appliedTemplates.length > 0 ? (
                  <div className="cp-banner cp-banner-info imp-inline-banner">
                    <Sparkles size={16} aria-hidden="true" />
                    <div>
                      已应用列策略记忆：
                      {planResult.appliedTemplates.map((t) => `「${t.name}」（${t.scope === 'class' ? '本班' : '共享'}，${t.matchedColumns} 列）`).join('、')}
                      。本次手工覆盖优先于模板。
                    </div>
                  </div>
                ) : (
                  <div className="imp-note-box is-soft">
                    <Info size={15} aria-hidden="true" /> 未应用模板记忆（本班/共享模板没有与当前列匹配的覆盖项），全部列使用自动识别。
                  </div>
                )}

                <div className="imp-table-wrap">
                  <table className="imp-table imp-policy-table">
                    <thead>
                      <tr>
                        <th>列</th>
                        <th>项目名</th>
                        <th>分组</th>
                        <th>自动策略</th>
                        <th>生效策略</th>
                        <th>样例值（次数）</th>
                        <th>状态</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.columns.map((col) => {
                        const effective = effectivePoliciesPreview.columnPolicies[col.normalized] ?? col.policy;
                        const touched = Object.prototype.hasOwnProperty.call(policyOverrides, col.normalized);
                        const changed = effective !== col.policy;
                        return (
                          <tr key={col.letter} className={effective === 'ignore' ? 'is-ignored' : ''}>
                            <td>
                              <span className="imp-col-letter">{col.letter}</span>
                            </td>
                            <td>
                              <div className="imp-col-name">{flatHeader(col.name)}</div>
                              {col.hint ? <div className="imp-col-hint">提示：{flatHeader(col.hint)}</div> : null}
                            </td>
                            <td>{col.group ?? <span className="imp-muted">—</span>}</td>
                            <td>
                              <span className="imp-policy-badge">{policyLabelOf(col.policy)}</span>
                            </td>
                            <td>
                              <select
                                className={`imp-input imp-input-sm imp-policy-select ${effective !== col.policy ? 'is-changed' : ''}`}
                                value={effective}
                                aria-label={`${flatHeader(col.name)} 的列策略`}
                                onChange={(e) => {
                                  const next = e.target.value as ColumnPolicyKind;
                                  setPolicyOverrides((prev) => ({ ...prev, [col.normalized]: next }));
                                }}
                              >
                                {COLUMN_POLICY_KINDS.map((kind) => (
                                  <option key={kind} value={kind}>
                                    {policyLabelOf(kind)}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <div className="imp-samples">
                                {col.samples.length === 0 ? (
                                  <span className="imp-muted">（空列）</span>
                                ) : (
                                  col.samples.map((sample) => (
                                    <span key={sample.value} className="imp-sample">
                                      {sample.value}
                                      <em>×{sample.count}</em>
                                    </span>
                                  ))
                                )}
                              </div>
                            </td>
                            <td>
                              <div className="imp-policy-status">
                                {effective === 'ignore' ? <span className="cp-badge">已忽略</span> : null}
                                {changed ? <span className="cp-badge cp-badge-warning">已覆盖</span> : null}
                                {touched ? (
                                  <button
                                    type="button"
                                    className="imp-link"
                                    onClick={() =>
                                      setPolicyOverrides((prev) => {
                                        const next = { ...prev };
                                        delete next[col.normalized];
                                        return next;
                                      })
                                    }
                                  >
                                    恢复自动
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="imp-ignored-cols">
                  <h4>
                    <span>已忽略的列（{parsed.ignoredColumns.length}）</span>
                    <span className="imp-muted">重复英文名列、其右侧 COUNTIF/统计辅助列、中文名、序号、空列均不参与计分</span>
                  </h4>
                  {parsed.ignoredColumns.length === 0 ? (
                    <span className="imp-muted">无</span>
                  ) : (
                    <div className="imp-ignored-list">
                      {parsed.ignoredColumns.map((c) => (
                        <span key={`${c.letter}-${c.reason}`} className="imp-ignored-chip" title={`${c.reason}${c.header ? ` · ${c.header}` : ''}`}>
                          <strong>{c.letter}</strong>
                          {c.header ? ` ${flatHeader(c.header)}` : ''}
                          <em>{IGNORED_REASON_LABEL[c.reason] ?? c.reason}</em>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {dataImages.length > 0 ? (
                  <div className="imp-image-panel">
                    <h4>
                      <span>数据行内嵌图片（{dataImages.length} 张）</span>
                      <span className="imp-muted">图片单元格需先标注语义才能确认；标注会写入图片标签库并随本次导入生效</span>
                    </h4>
                    <div className="imp-image-grid">
                      {dataImages.map((item) => {
                        const img = item.image;
                        const label = libraryLabelOf(img.hash);
                        return (
                          <div key={item.key} className="imp-image-item">
                            {img.dataURL ? (
                              <img src={img.dataURL} alt={`图片 ${img.id}`} className="imp-image-thumb" />
                            ) : (
                              <div className="imp-image-thumb is-missing">图片无法解析</div>
                            )}
                            <div className="imp-image-info">
                              <strong>{img.id}</strong>
                              <span className="imp-muted">
                                {img.hash ? `hash ${img.hash}` : '未能解析图片数据'} · 第 {item.rows.join('、')} 行 · {item.columns.map(flatHeader).join('、')}
                              </span>
                            </div>
                            <label className="imp-field imp-field-inline">
                              <span className="imp-sr-only">图片语义</span>
                              <select
                                className="imp-input imp-input-sm"
                                value={label ?? ''}
                                disabled={img.hash === null}
                                aria-label={`图片 ${img.id} 的语义标签`}
                                onChange={(e) => {
                                  if (img.hash === null) return;
                                  const value = e.target.value as ImageLabelValue;
                                  setImageLabelDecisions((prev) => ({ ...prev, [img.hash as string]: value }));
                                }}
                              >
                                <option value="" disabled>
                                  请选择语义…
                                </option>
                                {IMAGE_LABEL_VALUES.map((value) => (
                                  <option key={value} value={value}>
                                    {IMAGE_LABEL_TEXT[value]}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="cp-card imp-card">
                <div className="imp-card-head">
                  <h3>保存列策略记忆（可选）</h3>
                  <span className="imp-muted">只保存被手工覆盖或生效策略与自动识别不同的列；下次导入同班/共享同类表头时自动套用</span>
                </div>
                <label className="imp-check">
                  <input
                    type="checkbox"
                    checked={saveTemplate}
                    disabled={!saveTemplate && templateColumnsToSave.length === 0}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSaveTemplate(checked);
                      if (checked && templateName.trim() === '') {
                        setTemplateName(existingClassTemplate?.name ?? `${selectedClass?.name ?? '本班'} 列策略`);
                      }
                    }}
                  />
                  <span>保存/更新为本班列策略模板（本班专属，classId = 当前班级）</span>
                </label>
                {saveTemplate ? (
                  <div className="imp-template-box">
                    <label className="imp-field imp-field-grow">
                      <span>模板名称</span>
                      <input
                        className="imp-input"
                        value={templateName}
                        placeholder={`${selectedClass?.name ?? '本班'} 列策略`}
                        onChange={(e) => setTemplateName(e.target.value)}
                      />
                    </label>
                    <div className="imp-template-info">
                      {templateColumnsToSave.length === 0 ? (
                        <span className="imp-error-text">本次没有任何手工覆盖的列，无需保存模板</span>
                      ) : (
                        <span>
                          将保存 <strong>{templateColumnsToSave.length}</strong> 列到
                          {existingClassTemplate ? `已有本班模板「${existingClassTemplate.name}」` : '新模板'}：
                          {templateColumnsToSave
                            .slice(0, 6)
                            .map((c) => `${flatHeader(c.name)} → ${policyLabelOf(c.policy)}`)
                            .join('；')}
                          {templateColumnsToSave.length > 6 ? ' …' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}
                {!saveTemplate && templateColumnsToSave.length === 0 ? (
                  <p className="imp-muted imp-small">当前所有列均采用自动识别策略；修改任意列的策略后即可保存为本班模板。</p>
                ) : null}
              </section>

              <div className="imp-footer-bar">
                <button type="button" className="cp-btn cp-btn-secondary" onClick={() => setStep(2)}>
                  <ArrowLeft size={16} aria-hidden="true" /> 上一步
                </button>
                <button type="button" className="cp-btn cp-btn-primary" disabled={!canGoStep4} onClick={() => setStep(4)}>
                  下一步：预览确认 <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {/* ============ 步骤 4：预览确认 ============ */}
          {step === 4 && parsed && planResult ? (
            <Step4Preview
              parsed={parsed}
              result={planResult}
              expandedRows={expandedRows}
              setExpandedRows={setExpandedRows}
              submitting={submitting}
              submitError={submitError}
              onBack={() => setStep(3)}
              onConfirm={() => void handleConfirm()}
            />
          ) : null}

          {/* ============ 步骤 5：完成 ============ */}
          {step === 5 && completion ? (
            <div className="imp-step-body">
              <section className="cp-card imp-card imp-done">
                <div className="imp-done-icon">
                  <CheckCircle2 size={34} aria-hidden="true" />
                </div>
                <h3>{completion.outcome === 'corrected' ? '更正已完成' : '导入完成'}</h3>
                <p className="imp-done-sub">
                  {completion.className} · 第 {completion.lessonNo} 课{completion.lessonDate ? ` · ${completion.lessonDate}` : ''} ·{' '}
                  {completion.outcome === 'corrected' ? '已生成更正批次（只落每规则差值），原批次标记为“已被更正”' : '已生成新的导入批次并原子写入本地数据'}
                </p>
                <div className="imp-done-stats">
                  <div className="imp-mini-stat">
                    <span>批次类型</span>
                    <strong>{completion.outcome === 'corrected' ? '更正' : '导入'}</strong>
                  </div>
                  <div className="imp-mini-stat">
                    <span>涉及学生</span>
                    <strong>{completion.studentCount} 人</strong>
                  </div>
                  <div className="imp-mini-stat">
                    <span>新增学生</span>
                    <strong>{completion.newStudentCount} 人</strong>
                  </div>
                  <div className="imp-mini-stat">
                    <span>{completion.outcome === 'corrected' ? '较上次差值' : '请求总变化'}</span>
                    <strong>{signedText(completion.requestedDelta)}</strong>
                  </div>
                  <div className="imp-mini-stat">
                    <span>实际生效变化</span>
                    <strong>{signedText(completion.appliedDelta)}</strong>
                  </div>
                </div>
                <div className="imp-done-levels">
                  <ListChecks size={15} aria-hidden="true" />
                  <span>
                    升级 {completion.levelUp} 人 · 降级 {completion.levelDown} 人 · 被 0 截断 {completion.trimmedCount} 人
                    {completion.trimmedCount > 0
                      ? `（因成长值不能为负，实际生效 ${signedText(completion.appliedDelta)}，请求 ${signedText(completion.requestedDelta)}）`
                      : ''}
                  </span>
                </div>
                <div className="imp-done-actions">
                  <button type="button" className="cp-btn cp-btn-primary" onClick={() => navigate('/history')}>
                    <History size={16} aria-hidden="true" /> 查看评价历史
                  </button>
                  <button type="button" className="cp-btn cp-btn-secondary" onClick={() => navigate('/board')}>
                    <MonitorPlay size={16} aria-hidden="true" /> 打开大屏
                  </button>
                  <button type="button" className="cp-btn cp-btn-ghost" onClick={resetWizard}>
                    <RotateCcw size={16} aria-hidden="true" /> 继续导入
                  </button>
                </div>
              </section>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 步骤 4：预览确认（独立组件，避免主组件过长）
// ---------------------------------------------------------------------------
interface Step4Props {
  parsed: ParsedSheet;
  result: ImportPlanResult;
  expandedRows: Record<number, boolean>;
  setExpandedRows: (updater: (prev: Record<number, boolean>) => Record<number, boolean>) => void;
  submitting: boolean;
  submitError: string | null;
  onBack: () => void;
  onConfirm: () => void;
}

function Step4Preview({ parsed, result, expandedRows, setExpandedRows, submitting, submitError, onBack, onConfirm }: Step4Props) {
  const useDelta = result.prevBatch !== null; // correction 或 unchanged（已有生效批次时展示差值）
  const rows = result.rows;
  const blocking = result.blocking;
  const canConfirm = result.plan !== null && blocking.length === 0 && result.outcome !== 'unchanged' && !submitting;
  const unknownValues = result.unknownValues;
  const colorWarnings = result.colorWarnings;

  const matrixRules = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows) {
      const totals = useDelta && row.correction ? row.correction.deltaRuleTotals : row.full.ruleTotals;
      for (const t of totals) {
        if (t.points !== 0 && !map.has(t.ruleId)) map.set(t.ruleId, t.ruleName);
      }
    }
    // 若差值全为 0（例如 unchanged / 全零更正），仍展示全量中涉及过的规则，便于对照
    if (map.size === 0) {
      for (const row of rows) {
        for (const t of row.full.ruleTotals) if (!map.has(t.ruleId)) map.set(t.ruleId, t.ruleName);
      }
    }
    return [...map.entries()].map(([ruleId, ruleName]) => ({ ruleId, ruleName }));
  }, [rows, useDelta]);

  const toggleRow = (rowNumber: number) => {
    setExpandedRows((prev) => ({ ...prev, [rowNumber]: !prev[rowNumber] }));
  };

  return (
    <div className="imp-step-body">
      {/* 顶部结论 / 告警 */}
      {result.outcome === 'unchanged' ? (
        <div className="cp-banner cp-banner-info imp-result-banner" role="status">
          <Info size={18} aria-hidden="true" />
          <div>
            <strong>内容未变化，已跳过</strong>
            <div>
              本课已有内容完全相同的生效批次（{result.prevBatch?.title ?? '已有批次'}，来源哈希一致），无需重复导入，确认按钮已禁用。
              {parsed.includeHidden ? ' 当前勾选了「包含隐藏行」。' : ''}
            </div>
          </div>
        </div>
      ) : result.outcome === 'correction' ? (
        <div className="cp-banner cp-banner-warning imp-result-banner">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>将生成更正批次（只补差值）</strong>
            <div>
              第 {result.lessonNo} 课已有生效导入记录：{result.prevBatch?.title ?? '已有批次'}（原请求变化 {signedText(result.prevBatch?.requestedDelta ?? 0)}）。
              确认后原批次标记为「已被更正」；本次表中出现的学生按「本次全量 − 当前生效累计」计算每规则差值，未出现在本次表中的学生不变。
            </div>
          </div>
        </div>
      ) : (
        <div className="cp-banner cp-banner-info imp-result-banner">
          <FileSpreadsheet size={18} aria-hidden="true" />
          <div>
            <strong>将生成新的导入批次</strong>
            <div>
              {parsed.fileName} · Sheet「{parsed.sheetName}」· 第 {result.lessonNo ?? '—'} 课 · 参与 {rows.length} 名学生
              {result.hiddenIncluded ? '（含隐藏行）' : ''}。
            </div>
          </div>
        </div>
      )}

      {blocking.length > 0 ? (
        <div className="cp-banner cp-banner-danger imp-result-banner" role="alert">
          <XCircle size={18} aria-hidden="true" />
          <div>
            <strong>存在阻断项，暂不能确认（{blocking.length}）：</strong>
            <ul className="imp-issue-list">
              {blocking.slice(0, 12).map((b, i) => (
                <li key={`${b.code}-${i}`}>{b.message}</li>
              ))}
              {blocking.length > 12 ? <li>… 另有 {blocking.length - 12} 项</li> : null}
            </ul>
          </div>
        </div>
      ) : null}

      {colorWarnings.length > 0 ? (
        <div className="cp-banner cp-banner-warning imp-result-banner">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>口语颜色与天数不一致（{colorWarnings.length} 处，按颜色计分，非阻断）：</strong>
            <ul className="imp-issue-list">
              {colorWarnings.map((w) => (
                <li key={`${w.row}-${w.message}`}>
                  第 {w.row} 行 {w.student}：{w.message}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {result.unknownValues.length > 0 ? (
        <div className="cp-banner cp-banner-info imp-result-banner">
          <Info size={18} aria-hidden="true" />
          <div>
            <strong>未识别的值（{unknownValues.length} 处，需先处理）：</strong>
            <ul className="imp-issue-list">
              {unknownValues.slice(0, 10).map((u, i) => (
                <li key={`${u.row}-${u.columnName}-${i}`}>
                  第 {u.row} 行 {u.student} · {u.columnName}：{u.rawText === '' ? '（空白）' : u.rawText}（策略：{policyLabelOf(u.policy)}）
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {/* 汇总指标 */}
      <section className="cp-card imp-card">
        <div className="imp-card-head">
          <h3>本次结果预览</h3>
          <span className="imp-muted">
            {useDelta ? '规则矩阵展示“较上次差值”；展开行可查看本次全表来源列与原始值' : '规则矩阵展示每生按规则汇总分值；展开行可查看来源列与原始值'}
          </span>
        </div>
        <div className="imp-stat-row">
          <div className="imp-mini-stat">
            <span>参与学生</span>
            <strong>{result.classTotals.studentCount} 人</strong>
          </div>
          <div className="imp-mini-stat">
            <span>{useDelta ? '较上次差值合计' : '请求总变化（requestedDelta）'}</span>
            <strong className={result.classTotals.requestedDelta > 0 ? 'is-pos' : result.classTotals.requestedDelta < 0 ? 'is-neg' : ''}>
              {signedText(result.classTotals.requestedDelta)}
            </strong>
          </div>
          <div className="imp-mini-stat">
            <span>{useDelta ? '较上次实际生效' : '实际生效变化（appliedDelta）'}</span>
            <strong>{signedText(result.classTotals.appliedDelta)}</strong>
          </div>
          <div className="imp-mini-stat">
            <span>升级 / 降级</span>
            <strong>
              {result.classTotals.levelUp} / {result.classTotals.levelDown} 人
            </strong>
          </div>
          <div className="imp-mini-stat">
            <span>被 0 截断</span>
            <strong>{result.classTotals.trimmedCount} 人</strong>
          </div>
          {result.classTotals.newStudentCount > 0 ? (
            <div className="imp-mini-stat is-warn">
              <span>新增学生</span>
              <strong>{result.classTotals.newStudentCount} 人</strong>
            </div>
          ) : null}
        </div>

        {result.classTotals.trimmedCount > 0 ? (
          <div className="imp-note-box is-warn">
            <AlertTriangle size={15} aria-hidden="true" />
            <div>
              有 {result.classTotals.trimmedCount} 名学生因成长值不能为负被 0 截断：实际生效合计 {signedText(result.classTotals.appliedDelta)}，请求合计{' '}
              {signedText(result.classTotals.requestedDelta)}。
            </div>
          </div>
        ) : null}

        {rows.length === 0 ? (
          <div className="imp-empty">
            <p>没有可计分的学生行：请返回上一步检查名单匹配或名单外名字决策。</p>
          </div>
        ) : (
          <div className="imp-table-wrap">
            <table className="imp-table imp-matrix-table">
              <thead>
                <tr>
                  <th className="imp-col-student">学生</th>
                  {matrixRules.map((r) => (
                    <th key={r.ruleId} className="imp-num-col" title={r.ruleName}>
                      {r.ruleName}
                    </th>
                  ))}
                  <th className="imp-num-col">{useDelta ? '较上次差值' : '本次变化'}</th>
                  <th className="imp-num-col">成长值 前 → 后</th>
                  <th className="imp-num-col">实际生效</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const totals = useDelta && row.correction ? row.correction.deltaRuleTotals : row.full.ruleTotals;
                  const totalMap = new Map(totals.map((t) => [t.ruleId, t.points]));
                  const total = useDelta && row.correction ? row.correction.requestedDelta : row.full.requestedDelta;
                  const applied = useDelta && row.correction ? row.correction.appliedDelta : row.full.appliedDelta;
                  const before = useDelta && row.correction ? row.correction.growthBefore : row.growthBefore;
                  const after = before + applied;
                  const trimmed = applied !== total;
                  const expanded = expandedRows[row.row] === true;
                  return (
                    <FragmentRow
                      key={row.row}
                      row={row}
                      expanded={expanded}
                      onToggle={() => toggleRow(row.row)}
                      matrixRules={matrixRules}
                      totalMap={totalMap}
                      total={total}
                      applied={applied}
                      before={before}
                      after={after}
                      trimmed={trimmed}
                      useDelta={useDelta}
                      columnCount={matrixRules.length + 4}
                    />
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td className="imp-col-student">
                    <strong>全班合计（{rows.length} 人）</strong>
                  </td>
                  {matrixRules.map((r) => {
                    const sum = rows.reduce((acc, row) => {
                      const totals = useDelta && row.correction ? row.correction.deltaRuleTotals : row.full.ruleTotals;
                      return acc + (totals.find((t) => t.ruleId === r.ruleId)?.points ?? 0);
                    }, 0);
                    return (
                      <td key={r.ruleId} className="imp-num-col">
                        {sum === 0 ? <span className="imp-zero">·</span> : <span className={sum > 0 ? 'imp-pos' : 'imp-neg'}>{signedText(sum)}</span>}
                      </td>
                    );
                  })}
                  <td className="imp-num-col">
                    <strong className={result.classTotals.requestedDelta > 0 ? 'imp-pos' : result.classTotals.requestedDelta < 0 ? 'imp-neg' : ''}>
                      {signedText(result.classTotals.requestedDelta)}
                    </strong>
                  </td>
                  <td className="imp-num-col">—</td>
                  <td className="imp-num-col">
                    <strong>
                      {signedText(result.classTotals.appliedDelta)}
                      {result.classTotals.trimmedCount > 0 ? `（截断 ${result.classTotals.trimmedCount} 人）` : ''}
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* 名单与提示面板 */}
      <div className="imp-panels">
        {result.hiddenIncluded && result.rows.some((r) => r.hidden) ? (
          <div className="cp-card cp-card-compact imp-panel is-warn">
            <h4>
              <AlertTriangle size={15} aria-hidden="true" /> 已包含隐藏行计分
            </h4>
            <div className="imp-chip-list">
              {result.rows
                .filter((r) => r.hidden)
                .map((r) => (
                  <span key={r.row} className="imp-chip is-warn">
                    第 {r.row} 行 · {r.rawName}（{signedText(r.full.requestedDelta)}）
                  </span>
                ))}
            </div>
          </div>
        ) : result.hiddenSkipped.length > 0 ? (
          <div className="cp-card cp-card-compact imp-panel">
            <h4>
              <AlertTriangle size={15} aria-hidden="true" /> 已跳过隐藏行（{result.hiddenSkipped.length} 人）
            </h4>
            <div className="imp-chip-list">
              {result.hiddenSkipped.map((name) => (
                <span key={name} className="imp-chip">
                  {name}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {result.unmatchedIgnored.length > 0 ? (
          <div className="cp-card cp-card-compact imp-panel">
            <h4>
              <Info size={15} aria-hidden="true" /> 名单外名字已忽略（{result.unmatchedIgnored.length} 个）
            </h4>
            <div className="imp-chip-list">
              {result.unmatchedIgnored.map((name) => (
                <span key={name} className="imp-chip">
                  {name}（不计分）
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {result.newStudents.length > 0 ? (
          <div className="cp-card cp-card-compact imp-panel is-new">
            <h4>
              <Users size={15} aria-hidden="true" /> 将新增为本班学生（{result.newStudents.length} 人）
            </h4>
            <div className="imp-chip-list">
              {result.newStudents.map((s) => (
                <span key={s.key ?? s.englishName} className="imp-chip">
                  {s.englishName}
                  {s.chineseName ? `（${s.chineseName}）` : ''} · 宠物 {s.petId}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {result.missingRoster.length > 0 ? (
          <div className="cp-card cp-card-compact imp-panel">
            <h4>
              <Info size={15} aria-hidden="true" /> 名单内未出现（本课不变动，{result.missingRoster.length} 人）
            </h4>
            <div className="imp-chip-list">
              {result.missingRoster.map((s) => (
                <span key={s.studentId} className="imp-chip">
                  {s.englishName}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {result.templateToSave ? (
          <div className="cp-card cp-card-compact imp-panel is-new">
            <h4>
              <Sparkles size={15} aria-hidden="true" /> 将保存列策略记忆
            </h4>
            <div>
              「{result.templateToSave.name}」· {result.templateToSave.columns.length} 列（本班专属）
            </div>
          </div>
        ) : null}

        {result.warnings.length > 0 ? (
          <div className="cp-card cp-card-compact imp-panel">
            <h4>
              <Info size={15} aria-hidden="true" /> 其他提醒
            </h4>
            <ul className="imp-issue-list">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {submitError ? (
        <div className="cp-banner cp-banner-danger imp-inline-banner" role="alert">
          <XCircle size={16} aria-hidden="true" />
          <div>写入失败：{submitError}。当前向导状态已保留，可修正后重试。</div>
        </div>
      ) : null}

      <div className="imp-footer-bar">
        <button type="button" className="cp-btn cp-btn-secondary" onClick={onBack} disabled={submitting}>
          <ArrowLeft size={16} aria-hidden="true" /> 上一步
        </button>
        <div className="imp-footer-right">
          {blocking.length > 0 ? <span className="imp-error-text">请先处理上方 {blocking.length} 个阻断项</span> : null}
          <button type="button" className="cp-btn cp-btn-primary imp-confirm-btn" disabled={!canConfirm} onClick={onConfirm}>
            {submitting ? (
              <>
                <span className="imp-spinner" aria-hidden="true" /> 正在写入…
              </>
            ) : (
              <>
                <CheckCircle2 size={16} aria-hidden="true" /> {result.outcome === 'correction' ? '确认更正' : '确认导入'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

interface FragmentRowProps {
  row: PreviewStudentRow;
  expanded: boolean;
  onToggle: () => void;
  matrixRules: { ruleId: string; ruleName: string }[];
  totalMap: Map<string, number>;
  total: number;
  applied: number;
  before: number;
  after: number;
  trimmed: boolean;
  useDelta: boolean;
  columnCount: number;
}

function FragmentRow({ row, expanded, onToggle, matrixRules, totalMap, total, applied, before, after, trimmed, useDelta, columnCount }: FragmentRowProps) {
  const oralNotes = oralColorText(row);
  const effectsToShow = useDelta && row.correction ? row.correction.deltaEffects : row.full.effects;
  return (
    <>
      <tr className={`${row.hidden ? 'is-hidden-row' : ''} ${expanded ? 'is-expanded' : ''}`}>
        <td className="imp-col-student">
          <button type="button" className="imp-row-toggle" onClick={onToggle} aria-expanded={expanded} title="展开来源列与原始值">
            {expanded ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          </button>
          <span className="imp-student-name">{row.rawName}</span>
          {row.chineseName ? <span className="imp-student-cn">{row.chineseName}</span> : null}
          {row.isNew ? <span className="cp-badge cp-badge-info">新增</span> : null}
          {row.hidden ? <span className="cp-badge cp-badge-warning">隐藏行</span> : null}
          {row.targetLabel && row.targetLabel !== row.rawName ? <span className="imp-target-hint">→ {row.targetLabel}</span> : null}
        </td>
        {matrixRules.map((r) => {
          const points = totalMap.get(r.ruleId) ?? 0;
          return (
            <td key={r.ruleId} className="imp-num-col">
              {points === 0 ? <span className="imp-zero">·</span> : <span className={points > 0 ? 'imp-pos' : 'imp-neg'}>{signedText(points)}</span>}
            </td>
          );
        })}
        <td className="imp-num-col">
          <strong className={total > 0 ? 'imp-pos' : total < 0 ? 'imp-neg' : ''}>{signedText(total)}</strong>
        </td>
        <td className="imp-num-col">
          <span className="imp-growth">
            {before} <span className="imp-arrow">→</span> <strong>{after}</strong>
          </span>
        </td>
        <td className="imp-num-col">
          <span className={applied > 0 ? 'imp-pos' : applied < 0 ? 'imp-neg' : ''}>{signedText(applied)}</span>
          {trimmed ? (
            <div className="imp-trim-note" title={`请求 ${signedText(total)}，因成长值不能为负实际生效 ${signedText(applied)}`}>
              0 下限截断
            </div>
          ) : null}
        </td>
      </tr>
      {expanded ? (
        <tr className="imp-detail-row">
          <td colSpan={columnCount}>
            <div className="imp-detail-grid">
              <div>
                <h5>{useDelta ? '较上次差值（每规则）' : '规则汇总'}</h5>
                {effectsToShow.length === 0 ? (
                  <span className="imp-muted">无（本次无规则差值）</span>
                ) : (
                  <div className="imp-chip-list">
                    {effectsToShow.map((e, i) => (
                      <span key={`${e.ruleId}-${i}`} className={`imp-chip ${e.points > 0 ? 'is-pos' : 'is-neg'}`}>
                        {e.ruleName} {signedText(e.points)}
                        {useDelta ? '' : ` · ${flatHeader(e.columnName)} = ${e.rawText || '（空白）'}`}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {useDelta ? (
                <div>
                  <h5>本次全表明细（来源列 / 原始值）</h5>
                  {row.full.effects.length === 0 ? (
                    <span className="imp-muted">无触发项</span>
                  ) : (
                    <ul className="imp-effect-list">
                      {row.full.effects.map((e, i) => (
                        <li key={`${e.ruleId}-${e.columnName}-${i}`}>
                          <span className="imp-effect-col">{flatHeader(e.columnName)}</span>
                          <span className="imp-effect-raw">{e.rawText === '' ? '（空白）' : e.rawText}</span>
                          <span className="imp-effect-rule">
                            {e.ruleName} <strong className={e.points > 0 ? 'imp-pos' : 'imp-neg'}>{signedText(e.points)}</strong>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div>
                  <h5>来源列 / 原始值</h5>
                  {row.full.effects.length === 0 ? (
                    <span className="imp-muted">无触发项（本生本次变化为 0）</span>
                  ) : (
                    <ul className="imp-effect-list">
                      {row.full.effects.map((e, i) => (
                        <li key={`${e.ruleId}-${e.columnName}-${i}`}>
                          <span className="imp-effect-col">{flatHeader(e.columnName)}</span>
                          <span className="imp-effect-raw">{e.rawText === '' ? '（空白）' : e.rawText}</span>
                          <span className="imp-effect-rule">
                            {e.ruleName} <strong className={e.points > 0 ? 'imp-pos' : 'imp-neg'}>{signedText(e.points)}</strong>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {oralNotes.length > 0 || row.warnings.length > 0 ? (
                <div>
                  <h5>口语颜色与提醒</h5>
                  <div className="imp-chip-list">
                    {oralNotes.map((n) => (
                      <span key={n} className="imp-chip">
                        {n}
                      </span>
                    ))}
                    {row.warnings.map((w) => (
                      <span key={w} className="imp-chip is-warn">
                        <AlertTriangle size={12} aria-hidden="true" /> {w}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// /import 页面主入口：默认「粘贴导入（英文名 + 分数）」；高级反馈表明细导入作为次级标签保留（行为不变）
// ---------------------------------------------------------------------------
type ImportPageMode = 'paste' | 'feedback';

export default function ImportPage() {
  const [mode, setMode] = useState<ImportPageMode>('paste');
  return (
    <div className="imp-page qi-page">
      <div className="cp-page-header imp-header">
        <div>
          <div className="cp-eyebrow">
            <ListChecks size={14} aria-hidden="true" /> 批量导入 · QUICK IMPORT
          </div>
          <h2>批量导入</h2>
          <p>
            在 Excel 中用函数算好每次课后每个孩子的得分，复制「英文名 + 分数」两列粘贴进来，预览后一次给全班记上这次课的分数；手动加分照旧可用。需要上传完整反馈表时再用高级选项。
          </p>
        </div>
      </div>

      <div className="qi-tabs" role="tablist" aria-label="导入方式">
        <button
          type="button"
          role="tab"
          id="qi-tab-paste"
          aria-selected={mode === 'paste'}
          aria-controls="qi-panel-paste"
          className={`qi-tab${mode === 'paste' ? ' is-active' : ''}`}
          onClick={() => setMode('paste')}
        >
          <ListChecks size={16} aria-hidden="true" /> 粘贴导入（英文名 + 分数）
        </button>
        <button
          type="button"
          role="tab"
          id="qi-tab-feedback"
          aria-selected={mode === 'feedback'}
          aria-controls="qi-panel-feedback"
          className={`qi-tab${mode === 'feedback' ? ' is-active' : ''}`}
          onClick={() => setMode('feedback')}
        >
          <FileSpreadsheet size={16} aria-hidden="true" /> 高级：反馈表明细导入
        </button>
      </div>

      <div
        id="qi-panel-paste"
        role="tabpanel"
        aria-labelledby="qi-tab-paste"
        className="qi-tab-panel"
        hidden={mode !== 'paste'}
      >
        <PasteImportPanel />
      </div>
      <div
        id="qi-panel-feedback"
        role="tabpanel"
        aria-labelledby="qi-tab-feedback"
        className="qi-tab-panel"
        hidden={mode !== 'feedback'}
      >
        <FeedbackImportWizard embedded />
      </div>
    </div>
  );
}
