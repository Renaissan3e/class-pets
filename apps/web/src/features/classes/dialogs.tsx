/**
 * 班级与学生管理用到的弹窗集合：
 *  - ClassFormDialog（新建 / 重命名班级）
 *  - DeleteClassDialog（删除班级确认：空班物理删除；有学生则归档 + 软删）
 *  - AddStudentDialog（单个添加 / 批量粘贴，实时解析预览）
 *  - EditStudentDialog（编辑资料 / 更换宠物 / 改班级）
 *  - MoveStudentDialog（跨班移动）
 *  - DeleteStudentDialog（软删 / 彻底删除确认）
 *  - SinglePetDialog（单人更换宠物，复用 PetPickerModal）
 *  - BatchRandomPetDialog（批量随机更换宠物确认）
 *
 * 所有写操作都通过 store.dispatch 走 core 命令；core 返回的 message 直接内联展示。
 */
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Dices,
  Info,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  ClassData,
  ClassDeleteData,
  ClassRoom,
  Student,
  StudentAddCommand,
  StudentAssignPetData,
  StudentBulkAddData,
  StudentData,
  StudentInput,
  StudentMoveData,
  StudentUpdatePatch,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { Dialog } from '../../components/Dialog';
import { PetAvatar } from '../pets/PetImage';
import { PetPickerModal } from '../pets/PetPickerModal';
import { usePetPack } from '../pets/usePetPack';
import { getPetDisplayName, randomPetId } from '../pets/petsPack';
import { normalizeEnglishNameInput, parseBulkStudents, serializeValidRows } from './studentParse';
import './classes.css';

function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="cp-form-error" role="alert">
      <AlertTriangle size={16} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 新建 / 重命名班级
// ---------------------------------------------------------------------------

export interface ClassFormDialogProps {
  open: boolean;
  mode: 'create' | 'rename';
  classRoom?: ClassRoom | null;
  onClose: () => void;
  onCreated?: (classId: string) => void;
}

export function ClassFormDialog({ open, mode, classRoom = null, onClose, onCreated }: ClassFormDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const formId = useId();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(mode === 'rename' ? classRoom?.name ?? '' : '');
    setError(null);
    setBusy(false);
  }, [open, mode, classRoom]);

  const isRename = mode === 'rename';
  const title = isRename ? `重命名班级「${classRoom?.name ?? ''}」` : '新建班级';
  const description = isRename
    ? '班级名称不区分大小写唯一；重命名不会影响学生、成长值与历史记录。'
    : '班级名称不区分大小写唯一；创建后会自动切换到该班级。';

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (isRename) {
        if (!classRoom) return;
        const result = await dispatch<ClassData>({ type: 'class.rename', classId: classRoom.id, name });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        showToast({ message: `班级已重命名为「${name.trim().replace(/\s+/g, ' ')}」`, tone: 'success' });
        onClose();
        return;
      }
      const result = await dispatch<ClassData>({ type: 'class.add', name });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      showToast({ message: `已创建班级「${name.trim().replace(/\s+/g, ' ')}」`, tone: 'success' });
      onCreated?.(result.data.classId);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      size="sm"
      busy={busy}
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="submit" form={formId} className="cp-btn cp-btn-primary" disabled={busy}>
            {busy ? '保存中…' : isRename ? '保存名称' : '创建班级'}
          </button>
        </>
      }
    >
      <form id={formId} className="cp-form-stack" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <InlineError message={error} />
        <label className="cp-field">
          <span className="cp-field-label">
            班级名称 <span className="cp-required" aria-hidden="true">*</span>
          </span>
          <input
            type="text"
            className="cp-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：E4 睿学WX7"
            maxLength={40}
            autoComplete="off"
            aria-required="true"
            data-autofocus
            disabled={busy}
          />
          <span className="cp-field-hint">建议使用便于识别的班级名，例如「E4 好学WX5」。</span>
        </label>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// 删除班级确认
// ---------------------------------------------------------------------------

export interface DeleteClassDialogProps {
  open: boolean;
  classRoom: ClassRoom | null;
  /** 在读学生数 */
  activeCount: number;
  /** 该班全部学生数（含已软删） */
  totalCount: number;
  onClose: () => void;
  onDeleted?: (classId: string) => void;
}

export function DeleteClassDialog({
  open,
  classRoom,
  activeCount,
  totalCount,
  onClose,
  onDeleted,
}: DeleteClassDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(false);
  }, [open, classRoom?.id]);

  async function handleConfirm(): Promise<void> {
    if (!classRoom || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await dispatch<ClassDeleteData>({ type: 'class.delete', classId: classRoom.id });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (result.data.archived) {
        showToast({
          message: `班级「${classRoom.name}」已归档，${result.data.softDeletedStudentIds.length} 名学生已软删除（历史记录保留）`,
          tone: 'success',
        });
      } else {
        showToast({ message: `空班级「${classRoom.name}」已删除`, tone: 'success' });
      }
      onDeleted?.(classRoom.id);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const hasAnyStudent = totalCount > 0;

  return (
    <Dialog
      open={open}
      title={`删除班级「${classRoom?.name ?? ''}」？`}
      onClose={onClose}
      size="sm"
      icon={<Trash2 size={18} aria-hidden="true" />}
      iconTone={hasAnyStudent ? 'warning' : 'danger'}
      busy={busy}
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy} data-autofocus>
            取消
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-danger"
            onClick={() => void handleConfirm()}
            disabled={busy}
          >
            {busy ? '处理中…' : hasAnyStudent ? '归档并删除' : '确认删除'}
          </button>
        </>
      }
    >
      <InlineError message={error} />
      {hasAnyStudent ? (
        <div className="cp-banner cp-banner-warning">
          <AlertTriangle size={16} aria-hidden="true" />
          <div className="cp-banner-body">
            <p>
              该班共有 <strong>{totalCount}</strong> 名学生（其中在读 {activeCount} 人）。删除后：
            </p>
            <ul>
              <li>班级会被<strong>归档</strong>，不再出现在班级列表与加减分中；</li>
              <li>全部在读学生会被<strong>软删除</strong>，不再出现在名单和大屏中；</li>
              <li>成长值、宠物与历史计分批次仍保留，但归档班级无法在本页恢复。</li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="cp-banner cp-banner-info">
          <Info size={16} aria-hidden="true" />
          <p>这是一个空班级（没有学生，包括已删除学生），将被直接删除且不可恢复。</p>
        </div>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// 添加学生（单个 / 批量粘贴）
// ---------------------------------------------------------------------------

export type AddStudentTab = 'single' | 'bulk';

export interface AddStudentDialogProps {
  open: boolean;
  initialTab?: AddStudentTab;
  classRoom: ClassRoom | null;
  /** 当前班在读学生（用于同班重名校验） */
  students: Student[];
  onClose: () => void;
  onAdded?: (count: number) => void;
}

export function AddStudentDialog({
  open,
  initialTab = 'single',
  classRoom,
  students,
  onClose,
  onAdded,
}: AddStudentDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const { pack, pets } = usePetPack();
  const singleFormId = useId();
  const tabSingleRef = useRef<HTMLButtonElement>(null);
  const tabBulkRef = useRef<HTMLButtonElement>(null);

  const [tab, setTab] = useState<AddStudentTab>(initialTab);
  const [englishName, setEnglishName] = useState('');
  const [chineseName, setChineseName] = useState('');
  const [studentNo, setStudentNo] = useState('');
  const [pickedPetId, setPickedPetId] = useState<string | null>(null);
  const [petPickerOpen, setPetPickerOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setEnglishName('');
    setChineseName('');
    setStudentNo('');
    setPickedPetId(null);
    setPetPickerOpen(false);
    setBulkText('');
    setError(null);
    setBusy(false);
  }, [open, initialTab]);

  const parsed = useMemo(
    () => parseBulkStudents(bulkText, students.map((student) => student.englishName)),
    [bulkText, students],
  );

  const dialogOpen = open && classRoom !== null;

  function switchTab(next: AddStudentTab): void {
    setTab(next);
    setError(null);
  }

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next: AddStudentTab = tab === 'single' ? 'bulk' : 'single';
    switchTab(next);
    (next === 'single' ? tabSingleRef : tabBulkRef).current?.focus();
  }

  async function submitSingle(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || !classRoom) return;
    setBusy(true);
    setError(null);
    try {
      const name = normalizeEnglishNameInput(englishName);
      const petId = pickedPetId ?? randomPetId(pets);
      const cn = chineseName.trim();
      const no = studentNo.trim();
      const command: StudentAddCommand = {
        type: 'student.add',
        classId: classRoom.id,
        englishName: name,
        ...(cn !== '' ? { chineseName: cn } : {}),
        ...(no !== '' ? { studentNo: no } : {}),
        ...(petId !== null && petId !== '' ? { petId } : {}),
      };
      const result = await dispatch<StudentData>(command);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      showToast({
        message: `已添加学生「${name}」${petId ? ` · 宠物 ${getPetDisplayName(pack, petId)}` : ''}`,
        tone: 'success',
      });
      onAdded?.(1);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function submitBulk(): Promise<void> {
    if (busy || !classRoom) return;
    if (parsed.validRows.length === 0) {
      setError(parsed.totalLines === 0 ? '请先粘贴学生名单' : '没有可添加的有效行，请先修正有问题的行');
      return;
    }
    if (parsed.errorRows.length > 0) {
      setError(`还有 ${parsed.errorRows.length} 行存在问题，请先修正或点击「仅保留有效行」`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const items: StudentInput[] = parsed.validRows.map((row) => {
        const petId = randomPetId(pets);
        return {
          englishName: row.englishName,
          ...(row.chineseName !== '' ? { chineseName: row.chineseName } : {}),
          ...(row.studentNo !== '' ? { studentNo: row.studentNo } : {}),
          ...(petId !== null ? { petId } : {}),
        };
      });
      const result = await dispatch<StudentBulkAddData>({ type: 'student.bulkAdd', classId: classRoom.id, items });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      // core 的 bulkAdd 让同一批学生共享 sortOrder=MAX 与 createdAt，浏览器侧随机 id 会使名单顺序不稳定；
      // 这里用 student.reorder 把名单固定为「原有顺序 + 粘贴顺序」，保证预览顺序与列表一致。
      await dispatch({
        type: 'student.reorder',
        classId: classRoom.id,
        orderedIds: [...students.map((student) => student.id), ...result.data.studentIds],
      });
      showToast({
        message: `已批量添加 ${result.data.studentIds.length} 名学生${petIdHint(pets.length)}`,
        tone: 'success',
      });
      onAdded?.(result.data.studentIds.length);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  function petIdHint(petCount: number): string {
    return petCount > 0 ? '，并随机分配了宠物' : '';
  }

  function keepValidRows(): void {
    setBulkText(serializeValidRows(parsed.validRows));
    setError(null);
  }

  return (
    <>
      <Dialog
        open={dialogOpen}
        title={`添加学生 · ${classRoom?.name ?? ''}`}
        description="英文名必填且班内唯一（忽略大小写与空白）；中文名、学号选填。"
        onClose={onClose}
        size="lg"
        busy={busy}
        footer={
          tab === 'single' ? (
            <>
              <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
                取消
              </button>
              <button type="submit" form={singleFormId} className="cp-btn cp-btn-primary" disabled={busy}>
                <UserPlus size={16} aria-hidden="true" />
                {busy ? '添加中…' : '添加学生'}
              </button>
            </>
          ) : (
            <>
              <span className="cp-dialog-foot-note">
                {parsed.errorRows.length > 0
                  ? `请先修正或移除 ${parsed.errorRows.length} 行有问题的数据`
                  : parsed.validRows.length > 0
                    ? `将添加 ${parsed.validRows.length} 名学生`
                    : '粘贴名单后实时预览'}
              </span>
              <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-btn-primary"
                onClick={() => void submitBulk()}
                disabled={busy || parsed.validRows.length === 0 || parsed.errorRows.length > 0}
              >
                <UserPlus size={16} aria-hidden="true" />
                {busy ? '添加中…' : `确认添加 ${parsed.validRows.length} 人`}
              </button>
            </>
          )
        }
      >
        <div className="cp-tabs" role="tablist" aria-label="添加方式">
          <button
            ref={tabSingleRef}
            type="button"
            role="tab"
            id="cp-add-tab-single"
            aria-selected={tab === 'single'}
            aria-controls="cp-add-panel-single"
            tabIndex={tab === 'single' ? 0 : -1}
            className={`cp-tab${tab === 'single' ? ' is-active' : ''}`}
            onClick={() => switchTab('single')}
            onKeyDown={handleTabKeyDown}
            disabled={busy}
          >
            <UserPlus size={15} aria-hidden="true" />
            单个添加
          </button>
          <button
            ref={tabBulkRef}
            type="button"
            role="tab"
            id="cp-add-tab-bulk"
            aria-selected={tab === 'bulk'}
            aria-controls="cp-add-panel-bulk"
            tabIndex={tab === 'bulk' ? 0 : -1}
            className={`cp-tab${tab === 'bulk' ? ' is-active' : ''}`}
            onClick={() => switchTab('bulk')}
            onKeyDown={handleTabKeyDown}
            disabled={busy}
          >
            <ClipboardPaste size={15} aria-hidden="true" />
            批量粘贴
            {parsed.totalLines > 0 ? <span className="cp-tab-count">{parsed.totalLines}</span> : null}
          </button>
        </div>

        <InlineError message={error} />

        {tab === 'single' ? (
          <div id="cp-add-panel-single" role="tabpanel" aria-labelledby="cp-add-tab-single">
          <form
            id={singleFormId}
            className="cp-form-stack"
            onSubmit={(event) => void submitSingle(event)}
            noValidate
          >
            <div className="cp-form-grid">
              <label className="cp-field">
                <span className="cp-field-label">
                  英文名 <span className="cp-required" aria-hidden="true">*</span>
                </span>
                <input
                  type="text"
                  className="cp-input"
                  value={englishName}
                  onChange={(event) => setEnglishName(event.target.value)}
                  placeholder="例如：Ada"
                  autoComplete="off"
                  aria-required="true"
                  data-autofocus
                  disabled={busy}
                />
              </label>
              <label className="cp-field">
                <span className="cp-field-label">中文名</span>
                <input
                  type="text"
                  className="cp-input"
                  value={chineseName}
                  onChange={(event) => setChineseName(event.target.value)}
                  placeholder="选填，例如：小艾"
                  autoComplete="off"
                  disabled={busy}
                />
              </label>
              <label className="cp-field">
                <span className="cp-field-label">学号</span>
                <input
                  type="text"
                  className="cp-input"
                  value={studentNo}
                  onChange={(event) => setStudentNo(event.target.value)}
                  placeholder="选填，例如：01"
                  autoComplete="off"
                  disabled={busy}
                />
              </label>
              <div className="cp-field">
                <span className="cp-field-label">宠物</span>
                <div className="cp-pet-pick-row">
                  <div className="cp-pet-pick-preview">
                    {pickedPetId ? (
                      <PetAvatar petId={pickedPetId} level={1} size="sm" alt="" />
                    ) : (
                      <span className="cp-pet-pick-random" aria-hidden="true">
                        <Dices size={18} />
                      </span>
                    )}
                    <div className="cp-pet-pick-text">
                      <strong>{pickedPetId ? getPetDisplayName(pack, pickedPetId) : '随机宠物'}</strong>
                      <span>{pickedPetId ? pickedPetId : '添加时从素材包随机抽一只'}</span>
                    </div>
                    <button
                      type="button"
                      className="cp-btn cp-btn-secondary cp-btn-sm"
                      onClick={() => setPetPickerOpen(true)}
                      disabled={busy}
                    >
                      {pickedPetId ? '更换' : '指定宠物'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <p className="cp-field-hint">
              默认随机分配宠物（共 {pets.length || '—'} 只可选）；也可以点击「指定宠物」自己挑一只。宠物只影响形象，不影响成长值。
            </p>
          </form>
          </div>
        ) : (
          <div
            id="cp-add-panel-bulk"
            className="cp-form-stack"
            role="tabpanel"
            aria-labelledby="cp-add-tab-bulk"
          >
            <label className="cp-field">
              <span className="cp-field-label">粘贴名单（每行一名学生）</span>
              <textarea
                className="cp-textarea is-code cp-bulk-textarea"
                rows={6}
                value={bulkText}
                onChange={(event) => setBulkText(event.target.value)}
                placeholder={
                  '每行：英文名 [中文名] [学号]\n支持 Tab、英文逗号、中文逗号或两个以上空格分隔：\nAda\t小艾\t01\nAlex,小杰,02\nCindy，小欣\nDaniel D   小丹   04'
                }
                spellCheck={false}
                autoComplete="off"
                data-autofocus
                disabled={busy}
              />
              <span className="cp-field-hint">
                单个空格不会分列（英文名可含空格，如 Daniel D）；空行会被忽略；宠物将随机分配，可在添加后批量更换。
              </span>
            </label>

            <div className="cp-bulk-summary" aria-live="polite">
              <span className="cp-badge cp-badge-neutral">共 {parsed.totalLines} 行</span>
              <span className="cp-badge cp-badge-success">
                <CheckCircle2 size={13} aria-hidden="true" />
                可添加 {parsed.validRows.length}
              </span>
              {parsed.errorRows.length > 0 ? (
                <span className="cp-badge cp-badge-danger">
                  <AlertCircle size={13} aria-hidden="true" />
                  问题 {parsed.errorRows.length}
                </span>
              ) : null}
              {parsed.errorRows.length > 0 && parsed.validRows.length > 0 ? (
                <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={keepValidRows} disabled={busy}>
                  仅保留有效行
                </button>
              ) : null}
              {bulkText !== '' ? (
                <button
                  type="button"
                  className="cp-btn cp-btn-ghost cp-btn-sm"
                  onClick={() => setBulkText('')}
                  disabled={busy}
                >
                  清空
                </button>
              ) : null}
            </div>

            {parsed.rows.length === 0 ? (
              <div className="cp-bulk-empty">
                <ClipboardPaste size={22} aria-hidden="true" />
                <span>在上方粘贴或输入名单，这里会实时显示解析预览。</span>
              </div>
            ) : (
              <div className="cp-bulk-preview" role="table" aria-label="批量粘贴解析预览">
                <div className="cp-bulk-row cp-bulk-row-head" role="row">
                  <span role="columnheader">行</span>
                  <span role="columnheader">英文名</span>
                  <span role="columnheader">中文名</span>
                  <span role="columnheader">学号</span>
                  <span role="columnheader">校验结果</span>
                </div>
                <div className="cp-bulk-rows">
                  {parsed.rows.map((row) => (
                    <div
                      key={`${row.lineNo}-${row.raw}`}
                      className={`cp-bulk-row${row.ok ? ' is-ok' : ' is-error'}`}
                      role="row"
                    >
                      <span role="cell" className="cp-bulk-lineno">
                        {row.lineNo}
                      </span>
                      <span role="cell" className="cp-bulk-cell">
                        {row.englishName || <em className="cp-bulk-missing">（空）</em>}
                      </span>
                      <span role="cell" className="cp-bulk-cell">
                        {row.chineseName || <em className="cp-bulk-missing">—</em>}
                      </span>
                      <span role="cell" className="cp-bulk-cell">
                        {row.studentNo || <em className="cp-bulk-missing">—</em>}
                      </span>
                      <span role="cell" className="cp-bulk-status">
                        {row.ok ? (
                          <>
                            <CheckCircle2 size={14} aria-hidden="true" />
                            可添加
                          </>
                        ) : (
                          <>
                            <AlertCircle size={14} aria-hidden="true" />
                            {row.errors.join('；')}
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <PetPickerModal
        open={petPickerOpen && dialogOpen}
        title="选择宠物"
        description="为这名新学生指定宠物；添加后仍可随时更换。"
        initialPetId={pickedPetId}
        level={1}
        confirmLabel="使用这只宠物"
        onCancel={() => setPetPickerOpen(false)}
        onConfirm={(petId) => {
          setPickedPetId(petId);
          setPetPickerOpen(false);
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// 编辑学生（资料 / 宠物 / 班级）
// ---------------------------------------------------------------------------

export interface EditStudentDialogProps {
  open: boolean;
  student: Student | null;
  classes: ClassRoom[];
  /** 当前等级（用于展示宠物阶段图） */
  level: number;
  onClose: () => void;
}

export function EditStudentDialog({ open, student, classes, level, onClose }: EditStudentDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const { pack } = usePetPack();
  const formId = useId();
  const [englishName, setEnglishName] = useState('');
  const [chineseName, setChineseName] = useState('');
  const [studentNo, setStudentNo] = useState('');
  const [petId, setPetId] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [petPickerOpen, setPetPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const studentId = student?.id ?? null;
  useEffect(() => {
    if (!open || !student) return;
    setEnglishName(student.englishName);
    setChineseName(student.chineseName ?? '');
    setStudentNo(student.studentNo ?? '');
    setPetId(student.petId);
    setTargetClassId(student.classId);
    setPetPickerOpen(false);
    setError(null);
    setBusy(false);
    // 仅在打开或切换学生时重置表单，避免保存后的快照更新覆盖正在编辑的内容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, studentId]);

  const dialogOpen = open && student !== null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || !student) return;
    const patch: StudentUpdatePatch = {};
    const nextEnglish = normalizeEnglishNameInput(englishName);
    if (nextEnglish !== student.englishName) patch.englishName = nextEnglish;
    const cn = chineseName.trim();
    if (cn !== (student.chineseName ?? '')) patch.chineseName = cn === '' ? null : cn;
    const no = studentNo.trim();
    if (no !== (student.studentNo ?? '')) patch.studentNo = no === '' ? null : no;
    if (petId !== student.petId && petId !== '') patch.petId = petId;
    const moved = targetClassId !== student.classId && targetClassId !== '';
    if (Object.keys(patch).length === 0 && !moved) {
      onClose();
      return;
    }

    setBusy(true);
    setError(null);
    try {
      let updated = false;
      if (Object.keys(patch).length > 0) {
        const result = await dispatch<StudentData>({ type: 'student.update', studentId: student.id, patch });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        updated = true;
      }
      if (moved) {
        const moveResult = await dispatch<StudentMoveData>({
          type: 'student.move',
          studentId: student.id,
          classId: targetClassId,
        });
        if (!moveResult.ok) {
          setError(updated ? `资料已保存，但移动班级失败：${moveResult.message}` : moveResult.message);
          return;
        }
        const targetName = classes.find((item) => item.id === targetClassId)?.name ?? '目标班级';
        showToast({
          message: `已保存并将「${nextEnglish || student.englishName}」移到「${targetName}」`,
          tone: 'success',
        });
      } else {
        showToast({ message: `已保存「${nextEnglish || student.englishName}」的修改`, tone: 'success' });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog
        open={dialogOpen}
        title={`编辑学生 · ${student?.englishName ?? ''}`}
        description="修改姓名、学号、宠物或所在班级；英文名班内唯一（忽略大小写与空白）。"
        onClose={onClose}
        size="md"
        busy={busy}
        footer={
          <>
            <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form={formId} className="cp-btn cp-btn-primary" disabled={busy}>
              {busy ? '保存中…' : '保存修改'}
            </button>
          </>
        }
      >
        <form id={formId} className="cp-form-stack" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <InlineError message={error} />
          <div className="cp-form-grid">
            <label className="cp-field">
              <span className="cp-field-label">
                英文名 <span className="cp-required" aria-hidden="true">*</span>
              </span>
              <input
                type="text"
                className="cp-input"
                value={englishName}
                onChange={(event) => setEnglishName(event.target.value)}
                autoComplete="off"
                aria-required="true"
                data-autofocus
                disabled={busy}
              />
            </label>
            <label className="cp-field">
              <span className="cp-field-label">中文名</span>
              <input
                type="text"
                className="cp-input"
                value={chineseName}
                onChange={(event) => setChineseName(event.target.value)}
                placeholder="选填"
                autoComplete="off"
                disabled={busy}
              />
            </label>
            <label className="cp-field">
              <span className="cp-field-label">学号</span>
              <input
                type="text"
                className="cp-input"
                value={studentNo}
                onChange={(event) => setStudentNo(event.target.value)}
                placeholder="选填"
                autoComplete="off"
                disabled={busy}
              />
            </label>
            <div className="cp-field">
              <span className="cp-field-label">宠物</span>
              <div className="cp-pet-pick-row">
                <div className="cp-pet-pick-preview">
                  <PetAvatar petId={petId || student?.petId} level={level} size="sm" alt="" />
                  <div className="cp-pet-pick-text">
                    <strong>{getPetDisplayName(pack, petId || student?.petId)}</strong>
                    <span>Lv.{level} 阶段形象</span>
                  </div>
                  <button
                    type="button"
                    className="cp-btn cp-btn-secondary cp-btn-sm"
                    onClick={() => setPetPickerOpen(true)}
                    disabled={busy}
                  >
                    更换
                  </button>
                </div>
              </div>
            </div>
            <label className="cp-field is-full">
              <span className="cp-field-label">所在班级</span>
              <select
                className="cp-input"
                value={targetClassId}
                onChange={(event) => setTargetClassId(event.target.value)}
                disabled={busy || classes.length <= 1}
              >
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.id === student?.classId ? '（当前班级）' : ''}
                  </option>
                ))}
              </select>
              <span className="cp-field-hint">
                选择其它班级会同时把学生移到目标班末尾：成长值、宠物与历史记录保留，历史批次仍记原班级。
              </span>
            </label>
          </div>
        </form>
      </Dialog>

      <PetPickerModal
        open={petPickerOpen && dialogOpen}
        title={`更换「${student?.englishName ?? ''}」的宠物`}
        description="只改变宠物形象，成长值与等级不变。"
        initialPetId={petId}
        level={level}
        confirmLabel="使用这只宠物"
        onCancel={() => setPetPickerOpen(false)}
        onConfirm={(nextPetId) => {
          setPetId(nextPetId);
          setPetPickerOpen(false);
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// 跨班移动
// ---------------------------------------------------------------------------

export interface MoveStudentDialogProps {
  open: boolean;
  student: Student | null;
  classes: ClassRoom[];
  onClose: () => void;
}

export function MoveStudentDialog({ open, student, classes, onClose }: MoveStudentDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const formId = useId();
  const [targetClassId, setTargetClassId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const others = useMemo(
    () => (student ? classes.filter((item) => item.id !== student.classId) : []),
    [classes, student],
  );
  const studentId = student?.id ?? null;
  const firstOtherId = others[0]?.id ?? '';

  useEffect(() => {
    if (!open) return;
    setTargetClassId(firstOtherId);
    setError(null);
    setBusy(false);
  }, [open, studentId, firstOtherId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || !student) return;
    if (targetClassId === '') {
      setError('请选择目标班级');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await dispatch<StudentMoveData>({
        type: 'student.move',
        studentId: student.id,
        classId: targetClassId,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const targetName = classes.find((item) => item.id === targetClassId)?.name ?? '目标班级';
      showToast({ message: `已将「${student.englishName}」移到「${targetName}」`, tone: 'success' });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open && student !== null}
      title={`移动学生 · ${student?.englishName ?? ''}`}
      description="跨班移动会追加到目标班末尾，成长值、宠物与历史记录全部保留。"
      onClose={onClose}
      size="sm"
      busy={busy}
      footer={
        others.length === 0 ? (
          <button type="button" className="cp-btn cp-btn-primary" onClick={onClose}>
            知道了
          </button>
        ) : (
          <>
            <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="submit" form={formId} className="cp-btn cp-btn-primary" disabled={busy}>
              {busy ? '移动中…' : '确认移动'}
            </button>
          </>
        )
      }
    >
      <InlineError message={error} />
      {others.length === 0 ? (
        <div className="cp-banner cp-banner-info">
          <Info size={16} aria-hidden="true" />
          <p>
            还没有其它班级可以移动。<code className="cp-code-chip">{student?.englishName}</code> 当前在「
            {classes.find((item) => item.id === student?.classId)?.name ?? '当前班级'}」。请先在左侧「新建班级」，再回来移动。
          </p>
        </div>
      ) : (
        <form id={formId} className="cp-form-stack" onSubmit={(event) => void handleSubmit(event)}>
          <div className="cp-banner cp-banner-info">
            <Info size={16} aria-hidden="true" />
            <p>
              将 <strong>{student?.englishName}</strong>
              {student?.chineseName ? `（${student.chineseName}）` : ''} 从「
              {classes.find((item) => item.id === student?.classId)?.name ?? '当前班级'}」移到：
            </p>
          </div>
          <label className="cp-field">
            <span className="cp-field-label">目标班级</span>
            <select
              className="cp-input"
              value={targetClassId}
              onChange={(event) => setTargetClassId(event.target.value)}
              data-autofocus
              disabled={busy}
            >
              {others.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <span className="cp-field-hint">移动后学生按原顺序追加到目标班名单末尾，可再拖动调整顺序。</span>
          </label>
        </form>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// 删除学生确认
// ---------------------------------------------------------------------------

export interface DeleteStudentDialogProps {
  open: boolean;
  student: Student | null;
  /** 是否存在引用该学生的批次记录（有 → 软删可恢复；无 → 彻底删除） */
  referenced: boolean;
  onClose: () => void;
}

export function DeleteStudentDialog({ open, student, referenced, onClose }: DeleteStudentDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(false);
  }, [open, student?.id]);

  async function handleConfirm(): Promise<void> {
    if (!student || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await dispatch<{ studentId: string; hardDeleted: boolean }>({
        type: 'student.delete',
        studentId: student.id,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (result.data.hardDeleted) {
        showToast({ message: `已彻底删除「${student.englishName}」（没有计分记录，不可恢复）`, tone: 'success' });
      } else {
        showToast({ message: `已将「${student.englishName}」移到已删除列表，可随时恢复`, tone: 'success' });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open && student !== null}
      title={`删除学生「${student?.englishName ?? ''}」？`}
      onClose={onClose}
      size="sm"
      icon={<Trash2 size={18} aria-hidden="true" />}
      iconTone={referenced ? 'warning' : 'danger'}
      busy={busy}
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy} data-autofocus>
            取消
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-danger"
            onClick={() => void handleConfirm()}
            disabled={busy}
          >
            {busy ? '删除中…' : referenced ? '移到已删除' : '彻底删除'}
          </button>
        </>
      }
    >
      <InlineError message={error} />
      {referenced ? (
        <div className="cp-banner cp-banner-info">
          <Info size={16} aria-hidden="true" />
          <div className="cp-banner-body">
            <p>
              「{student?.englishName}
              {student?.chineseName ? `（${student.chineseName}）` : ''}」已有计分批次记录，删除后会：
            </p>
            <ul>
              <li>从当前班名单、加减分操作台与大屏中消失；</li>
              <li>被<strong>软删除</strong>，历史记录仍保留，可在「已删除学生」中一键恢复（成长值与宠物不变）。</li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="cp-banner cp-banner-warning">
          <AlertTriangle size={16} aria-hidden="true" />
          <div className="cp-banner-body">
            <p>
              「{student?.englishName}
              {student?.chineseName ? `（${student.chineseName}）` : ''}」还没有任何计分批次记录，删除后会被<strong>彻底删除</strong>且无法恢复
              {student && student.growth > 0 ? `（当前成长值 ${student.growth}）` : ''}。
            </p>
          </div>
        </div>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// 单人更换宠物
// ---------------------------------------------------------------------------

export interface SinglePetDialogProps {
  open: boolean;
  student: Student | null;
  level: number;
  onClose: () => void;
}

export function SinglePetDialog({ open, student, level, onClose }: SinglePetDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const { pack } = usePetPack();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(false);
  }, [open, student?.id]);

  async function handleConfirm(petId: string): Promise<void> {
    if (!student || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await dispatch<StudentAssignPetData>({
        type: 'student.assignPet',
        assignments: [{ studentId: student.id, petId }],
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      showToast({
        message: `已将「${student.englishName}」的宠物换为「${getPetDisplayName(pack, petId)}」`,
        tone: 'success',
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <PetPickerModal
      open={open && student !== null}
      title={`更换「${student?.englishName ?? ''}」的宠物`}
      description="只改变宠物形象，成长值与等级不变。"
      initialPetId={student?.petId ?? null}
      level={level}
      confirmLabel="确认更换"
      busy={busy}
      error={error}
      onCancel={onClose}
      onConfirm={(petId) => void handleConfirm(petId)}
    />
  );
}

// ---------------------------------------------------------------------------
// 批量随机更换宠物确认
// ---------------------------------------------------------------------------

export interface BatchRandomPetDialogProps {
  open: boolean;
  students: Student[];
  onClose: () => void;
}

export function BatchRandomPetDialog({ open, students, onClose }: BatchRandomPetDialogProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const { pets } = usePetPack();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(false);
  }, [open]);

  async function handleConfirm(): Promise<void> {
    if (busy) return;
    if (students.length === 0) {
      setError('请先勾选要更换宠物的学生');
      return;
    }
    if (pets.length === 0) {
      setError('宠物素材包尚未加载完成，无法随机分配宠物，请稍后重试');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const assignments = students
        .map((student) => ({ studentId: student.id, petId: randomPetId(pets) }))
        .filter((item): item is { studentId: string; petId: string } => item.petId !== null);
      const result = await dispatch<StudentAssignPetData>({ type: 'student.assignPet', assignments });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      showToast({
        message: `已为 ${result.data.updated} 名学生随机更换宠物（成长值不变）`,
        tone: 'success',
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      title={`随机更换 ${students.length} 名学生的宠物？`}
      description="将从素材包中为每名学生各随机抽一只宠物，覆盖当前宠物；成长值、等级与历史记录不变。"
      onClose={onClose}
      size="sm"
      icon={<Dices size={18} aria-hidden="true" />}
      iconTone="info"
      busy={busy}
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy} data-autofocus>
            取消
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-primary"
            onClick={() => void handleConfirm()}
            disabled={busy || students.length === 0}
          >
            <Dices size={16} aria-hidden="true" />
            {busy ? '分配中…' : '确认随机更换'}
          </button>
        </>
      }
    >
      <InlineError message={error} />
      <div className="cp-name-chip-list" aria-label="将更换宠物的学生">
        {students.map((student) => (
          <span className="cp-name-chip" key={student.id}>
            {student.englishName}
            {student.chineseName ? <em>{student.chineseName}</em> : null}
          </span>
        ))}
      </div>
    </Dialog>
  );
}
