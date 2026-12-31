/**
 * 班级与学生管理页（#/classes）：
 *  - 左侧班级列表：新建 / 重命名 / 删除 / 当前高亮 / 人数；也是跨班拖拽的落点；
 *  - 右侧学生名单：搜索、勾选批量换宠物、上移/下移/拖拽排序、编辑、移动、删除、恢复；
 *  - 所有写操作 dispatch core 命令（class.* / student.*），失败时展示 core 返回的 message。
 *
 * 视觉（docs/ui-redesign-plan.md E.2）：「点名册的秩序」——桌面 56px 行高的点名册列表，
 * 成长列用 8 段成长阶梯（GrowthLadder）+「Lv.N / 成长值 X · 再 +N 升级」承载语义；
 * 窄屏改为三行卡片式（姓名 / 宠物+成长 / 排序），行高约 130px。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Dices,
  FolderPlus,
  GripVertical,
  PawPrint,
  Pencil,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_LEVEL_THRESHOLDS,
  levelProgress,
  type ClassRoom,
  type Student,
  type StudentAssignPetData,
  type StudentData,
  type StudentMoveData,
} from '@class-pets/core';
import { GrowthLadder } from '../../components/GrowthLadder';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { activeClasses, activeStudents, resolveCurrentClassId } from '../../store/selectors';
import { PetAvatar } from '../pets/PetImage';
import { PetPickerModal } from '../pets/PetPickerModal';
import { usePetPack } from '../pets/usePetPack';
import { getPetDisplayName } from '../pets/petsPack';
import {
  AddStudentDialog,
  BatchRandomPetDialog,
  ClassFormDialog,
  DeleteClassDialog,
  DeleteStudentDialog,
  EditStudentDialog,
  MoveStudentDialog,
  SinglePetDialog,
} from './dialogs';
import './classes.css';

const DRAG_MIME = 'application/x-cp-student';

/** 当前等级内进度 0..1（满级恒为 1），供 GrowthLadder 使用 */
function ladderFill(progress: { isMax: boolean; current: number; required: number }): number {
  if (progress.isMax) return 1;
  if (!Number.isFinite(progress.required) || progress.required <= 0) return 0;
  return Math.min(1, Math.max(0, progress.current / progress.required));
}

export default function ClassesPage() {
  const snapshot = useAppStore((state) => state.snapshot);
  const devicePrefs = useAppStore((state) => state.devicePrefs);
  const dispatch = useAppStore((state) => state.dispatch);
  const updatePrefs = useAppStore((state) => state.updatePrefs);
  const { showToast } = useToast();
  const { pack } = usePetPack();

  // 弹窗状态
  const [classForm, setClassForm] = useState<{ mode: 'create' | 'rename'; classRoom: ClassRoom | null } | null>(null);
  const [deleteClassTarget, setDeleteClassTarget] = useState<ClassRoom | null>(null);
  const [addDialog, setAddDialog] = useState<{ tab: 'single' | 'bulk' } | null>(null);
  const [editTarget, setEditTarget] = useState<Student | null>(null);
  const [moveTarget, setMoveTarget] = useState<Student | null>(null);
  const [deleteStudentTarget, setDeleteStudentTarget] = useState<Student | null>(null);
  const [petTarget, setPetTarget] = useState<Student | null>(null);
  const [batchRandomOpen, setBatchRandomOpen] = useState(false);
  const [batchChooseOpen, setBatchChooseOpen] = useState(false);
  const [batchPetBusy, setBatchPetBusy] = useState(false);
  const [batchPetError, setBatchPetError] = useState<string | null>(null);

  // 列表状态
  const [query, setQuery] = useState('');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [showDeleted, setShowDeleted] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dragOverClassId, setDragOverClassId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);

  // 派生数据
  const classes = useMemo(() => (snapshot ? activeClasses(snapshot) : []), [snapshot]);
  const currentClassId = snapshot ? resolveCurrentClassId(snapshot, devicePrefs) : null;
  const currentClass = classes.find((item) => item.id === currentClassId) ?? null;
  const students = useMemo(
    () => (snapshot && currentClassId ? activeStudents(snapshot, currentClassId) : []),
    [snapshot, currentClassId],
  );
  const deletedStudents = useMemo(() => {
    if (!snapshot || !currentClassId) return [];
    return snapshot.students
      .filter((student) => student.classId === currentClassId && !student.active)
      .sort((a, b) => a.englishName.localeCompare(b.englishName, 'en', { sensitivity: 'base' }));
  }, [snapshot, currentClassId]);
  const classCounts = useMemo(() => {
    const map = new Map<string, { active: number; total: number }>();
    if (!snapshot) return map;
    for (const item of snapshot.classes) map.set(item.id, { active: 0, total: 0 });
    for (const student of snapshot.students) {
      const entry = map.get(student.classId);
      if (!entry) continue;
      entry.total += 1;
      if (student.active) entry.active += 1;
    }
    return map;
  }, [snapshot]);
  /** 当前学期批次里出现过的学生 id（有记录 → 删除=软删；无记录 → 彻底删除） */
  const referencedStudentIds = useMemo(() => {
    const ids = new Set<string>();
    if (!snapshot) return ids;
    for (const batch of snapshot.batches) {
      for (const row of batch.students) ids.add(row.studentId);
    }
    return ids;
  }, [snapshot]);
  const thresholds = snapshot?.settings.levelThresholds ?? DEFAULT_LEVEL_THRESHOLDS;
  const petNameOf = useCallback((petId: string) => getPetDisplayName(pack, petId), [pack]);

  const keyword = query.trim().toLowerCase();
  const filteredStudents = useMemo(() => {
    if (keyword === '') return students;
    return students.filter((student) => {
      const haystack = `${student.englishName} ${student.chineseName ?? ''} ${student.studentNo ?? ''} ${petNameOf(student.petId)}`.toLowerCase();
      return haystack.includes(keyword);
    });
  }, [students, keyword, petNameOf]);

  const orderIndex = useMemo(() => {
    const map = new Map<string, number>();
    students.forEach((student, index) => map.set(student.id, index));
    return map;
  }, [students]);

  const checkedStudents = useMemo(() => students.filter((student) => checkedIds.has(student.id)), [students, checkedIds]);
  const allChecked = students.length > 0 && checkedStudents.length === students.length;
  const someChecked = checkedStudents.length > 0 && !allChecked;

  const deleteReferenced = deleteStudentTarget !== null && referencedStudentIds.has(deleteStudentTarget.id);
  const deleteClassCounts = deleteClassTarget
    ? classCounts.get(deleteClassTarget.id) ?? { active: 0, total: 0 }
    : { active: 0, total: 0 };

  // 当前班级写入 devicePrefs.currentClassId（含偏好失效时的回退）
  useEffect(() => {
    if (currentClassId !== null && devicePrefs.currentClassId !== currentClassId) {
      void updatePrefs({ currentClassId });
    }
  }, [currentClassId, devicePrefs.currentClassId, updatePrefs]);

  // 切换班级：清空搜索、勾选与已删除面板
  useEffect(() => {
    setQuery('');
    setCheckedIds(new Set());
    setShowDeleted(false);
    setBatchChooseOpen(false);
    setBatchRandomOpen(false);
    setBatchPetError(null);
  }, [currentClassId]);

  // 名单变化后剔除已不存在的勾选项
  const studentIdsKey = students.map((student) => student.id).join('|');
  useEffect(() => {
    setCheckedIds((previous) => {
      if (previous.size === 0) return previous;
      const valid = new Set(students.map((student) => student.id));
      const next = new Set([...previous].filter((id) => valid.has(id)));
      return next.size === previous.size ? previous : next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentIdsKey]);

  // ---- 班级操作 ----
  function handleSelectClass(classId: string): void {
    if (classId === currentClassId) return;
    void updatePrefs({ currentClassId: classId });
  }

  function handleClassCreated(classId: string): void {
    void updatePrefs({ currentClassId: classId });
  }

  function handleClassDeleted(deletedId: string): void {
    const fresh = useAppStore.getState().snapshot;
    const remaining = fresh ? activeClasses(fresh).filter((item) => item.id !== deletedId) : [];
    const keepCurrent =
      currentClassId !== null && currentClassId !== deletedId && remaining.some((item) => item.id === currentClassId);
    const nextId = keepCurrent ? currentClassId : remaining[0]?.id ?? null;
    void updatePrefs({ currentClassId: nextId });
  }

  // ---- 勾选 ----
  function toggleChecked(id: string): void {
    setCheckedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllChecked(): void {
    setCheckedIds(allChecked ? new Set() : new Set(students.map((student) => student.id)));
  }

  // ---- 排序（student.reorder）----
  async function reorder(orderedIds: string[]): Promise<void> {
    if (!currentClassId || orderedIds.length !== students.length) return;
    const result = await dispatch({ type: 'student.reorder', classId: currentClassId, orderedIds });
    if (!result.ok) {
      showToast({ message: `排序失败：${result.message}`, tone: 'error' });
    }
  }

  function moveBy(studentId: string, delta: -1 | 1): void {
    const index = students.findIndex((student) => student.id === studentId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= students.length) return;
    const ids = students.map((student) => student.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(target, 0, moved);
    void reorder(ids);
  }

  function dropOnStudent(draggedId: string, targetId: string): void {
    if (draggedId === targetId) return;
    const from = students.findIndex((student) => student.id === draggedId);
    const to = students.findIndex((student) => student.id === targetId);
    if (from < 0 || to < 0) return;
    const ids = students.map((student) => student.id);
    ids.splice(from, 1);
    const targetIndex = ids.indexOf(targetId);
    if (from < to) ids.splice(targetIndex + 1, 0, draggedId);
    else ids.splice(targetIndex, 0, draggedId);
    void reorder(ids);
  }

  // ---- 拖拽（班内排序 + 跨班移动）----
  function handleDragStart(event: DragEvent<HTMLElement>, studentId: string): void {
    draggingIdRef.current = studentId;
    setDraggingId(studentId);
    event.dataTransfer.effectAllowed = 'move';
    try {
      event.dataTransfer.setData(DRAG_MIME, studentId);
      event.dataTransfer.setData('text/plain', studentId);
    } catch {
      // 某些环境不允许写自定义 MIME，回退到 ref
    }
  }

  function handleDragEnd(): void {
    draggingIdRef.current = null;
    setDraggingId(null);
    setDropTargetId(null);
    setDragOverClassId(null);
  }

  function readDraggedId(event: DragEvent<HTMLElement>): string | null {
    try {
      const value = event.dataTransfer.getData(DRAG_MIME) || event.dataTransfer.getData('text/plain');
      if (value !== '') return value;
    } catch {
      // ignore
    }
    return draggingIdRef.current;
  }

  function rowDragOver(event: DragEvent<HTMLLIElement>, studentId: string): void {
    const dragged = draggingIdRef.current;
    if (!dragged || dragged === studentId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropTargetId !== studentId) setDropTargetId(studentId);
  }

  function rowDragLeave(event: DragEvent<HTMLLIElement>, studentId: string): void {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    if (dropTargetId === studentId) setDropTargetId(null);
  }

  function rowDrop(event: DragEvent<HTMLLIElement>, studentId: string): void {
    const draggedId = readDraggedId(event);
    if (!draggedId) return;
    event.preventDefault();
    setDropTargetId(null);
    dropOnStudent(draggedId, studentId);
  }

  async function moveStudentToClass(studentId: string, targetClassId: string): Promise<void> {
    const student = snapshot?.students.find((item) => item.id === studentId);
    const target = classes.find((item) => item.id === targetClassId);
    if (!student || !student.active || !target) return;
    const result = await dispatch<StudentMoveData>({ type: 'student.move', studentId, classId: targetClassId });
    if (result.ok) {
      showToast({ message: `已将「${student.englishName}」移到「${target.name}」`, tone: 'success' });
    } else {
      showToast({ message: `移动失败：${result.message}`, tone: 'error' });
    }
  }

  function classDragOver(event: DragEvent<HTMLLIElement>, classId: string): void {
    if (!draggingIdRef.current || classId === currentClassId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverClassId !== classId) setDragOverClassId(classId);
  }

  function classDragLeave(event: DragEvent<HTMLLIElement>, classId: string): void {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    if (dragOverClassId === classId) setDragOverClassId(null);
  }

  function classDrop(event: DragEvent<HTMLLIElement>, classId: string): void {
    const draggedId = readDraggedId(event);
    if (dragOverClassId === classId) setDragOverClassId(null);
    if (!draggedId || classId === currentClassId) return;
    event.preventDefault();
    void moveStudentToClass(draggedId, classId);
  }

  // ---- 批量宠物 ----
  function openBatchChoose(): void {
    if (checkedStudents.length === 0) {
      showToast({ message: '请先勾选要更换宠物的学生', tone: 'warning' });
      return;
    }
    setBatchPetError(null);
    setBatchChooseOpen(true);
  }

  async function handleBatchChooseConfirm(petId: string): Promise<void> {
    if (batchPetBusy || checkedStudents.length === 0) return;
    setBatchPetBusy(true);
    setBatchPetError(null);
    try {
      const result = await dispatch<StudentAssignPetData>({
        type: 'student.assignPet',
        assignments: checkedStudents.map((student) => ({ studentId: student.id, petId })),
      });
      if (!result.ok) {
        setBatchPetError(result.message);
        return;
      }
      showToast({
        message: `已为 ${result.data.updated} 名学生指定宠物「${getPetDisplayName(pack, petId)}」`,
        tone: 'success',
      });
      setBatchChooseOpen(false);
    } finally {
      setBatchPetBusy(false);
    }
  }

  // ---- 恢复已删除学生 ----
  async function handleRestore(student: Student): Promise<void> {
    const result = await dispatch<StudentData>({ type: 'student.restore', studentId: student.id });
    if (result.ok) {
      showToast({ message: `已恢复学生「${student.englishName}」，并追加到名单末尾`, tone: 'success' });
    } else {
      showToast({ message: `恢复失败：${result.message}`, tone: 'error' });
    }
  }

  if (snapshot === null) {
    return (
      <div className="cp-card cp-empty">
        <div className="cp-empty-icon">
          <Users size={22} aria-hidden="true" />
        </div>
        <h3>正在加载班级数据…</h3>
        <p>如果长时间没有响应，请刷新页面重试。</p>
      </div>
    );
  }

  const checkedCount = checkedStudents.length;
  const filterHint = keyword !== '' ? ` · 筛选出 ${filteredStudents.length} 人` : '';

  return (
    <div className="cp-classes-page">
      <header className="cp-page-header">
        <div>
          <h2>班级与学生</h2>
          <p>管理名单、宠物与顺序；删除后可在「已删除学生」恢复。</p>
        </div>
        <div className="cp-classes-head-actions">
          <button
            type="button"
            className="cp-btn cp-btn-secondary"
            onClick={() => setClassForm({ mode: 'create', classRoom: null })}
          >
            <FolderPlus size={16} aria-hidden="true" />
            新建班级
          </button>
        </div>
      </header>

      {classes.length === 0 ? (
        <section className="cp-card cp-empty" aria-label="还没有班级">
          <div className="cp-empty-icon">
            <FolderPlus size={22} aria-hidden="true" />
          </div>
          <h3>还没有班级，先创建一个吧</h3>
          <p>创建班级后就可以添加学生、选择宠物并开始加减分；也可以在「总览」页一键载入演示数据先体验完整流程。</p>
          <div className="cp-empty-actions">
            <button
              type="button"
              className="cp-btn cp-btn-primary"
              onClick={() => setClassForm({ mode: 'create', classRoom: null })}
            >
              <FolderPlus size={16} aria-hidden="true" />
              新建班级
            </button>
            <Link to="/" className="cp-btn cp-btn-secondary">
              去总览看看
            </Link>
          </div>
        </section>
      ) : (
        <div className="cp-classes-layout">
          {/* 左侧：班级列表 */}
          <aside className="cp-classes-sidebar" aria-label="班级列表">
            <div className="cp-classes-sidebar-head">
              <h3>
                班级 <span className="cp-count">{classes.length}</span>
              </h3>
            </div>
            <ul className="cp-class-list">
              {classes.map((item) => {
                const counts = classCounts.get(item.id) ?? { active: 0, total: 0 };
                const isCurrent = item.id === currentClassId;
                const isDropOver = dragOverClassId === item.id && !isCurrent;
                return (
                  <li
                    key={item.id}
                    className={`cp-class-item${isCurrent ? ' is-active' : ''}${isDropOver ? ' is-drop-target' : ''}${
                      draggingId !== null && !isCurrent ? ' is-droppable' : ''
                    }`}
                    onDragOver={(event) => classDragOver(event, item.id)}
                    onDragLeave={(event) => classDragLeave(event, item.id)}
                    onDrop={(event) => classDrop(event, item.id)}
                  >
                    <button
                      type="button"
                      className="cp-class-select"
                      onClick={() => handleSelectClass(item.id)}
                      aria-current={isCurrent ? 'true' : undefined}
                      title={isCurrent ? `当前班级：${item.name}` : `切换到 ${item.name}`}
                    >
                      <span className="cp-class-name">{item.name}</span>
                      <span className="cp-class-meta">
                        {counts.active} 人{counts.total > counts.active ? ` · 已删 ${counts.total - counts.active}` : ''}
                        {isCurrent ? ' · 当前班' : ''}
                      </span>
                      {isDropOver ? <span className="cp-class-drop-hint">松开鼠标，移入此班</span> : null}
                    </button>
                    <div className="cp-class-actions">
                      <button
                        type="button"
                        className="cp-icon-btn cp-icon-btn-sm"
                        aria-label={`重命名班级 ${item.name}`}
                        title="重命名班级"
                        onClick={() => setClassForm({ mode: 'rename', classRoom: item })}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="cp-icon-btn cp-icon-btn-sm is-danger"
                        aria-label={`删除班级 ${item.name}`}
                        title="删除班级"
                        onClick={() => setDeleteClassTarget(item)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="cp-classes-sidebar-hint">拖到其它班级可跨班移动，成长值随学生保留。</p>
          </aside>

          {/* 右侧：当前班级学生 */}
          <div className="cp-classes-main">
            <div className="cp-classes-toolbar">
              <div className="cp-classes-title">
                <h3>{currentClass?.name ?? '班级'}</h3>
                <span className="cp-classes-sub">
                  {students.length} 名在读{deletedStudents.length > 0 ? ` · ${deletedStudents.length} 名已删除` : ''}
                  {filterHint}
                </span>
              </div>
              <div className="cp-classes-actions">
                <button
                  type="button"
                  className="cp-btn cp-btn-primary cp-btn-sm"
                  onClick={() => setAddDialog({ tab: 'single' })}
                >
                  <UserPlus size={15} aria-hidden="true" />
                  添加学生
                </button>
                <button
                  type="button"
                  className="cp-btn cp-btn-secondary cp-btn-sm"
                  onClick={() => setAddDialog({ tab: 'bulk' })}
                >
                  <ClipboardPaste size={15} aria-hidden="true" />
                  批量粘贴
                </button>
                <Link to="/score" className="cp-btn cp-btn-ghost is-accent cp-btn-sm">
                  <Sparkles size={15} aria-hidden="true" />
                  去加减分
                </Link>
              </div>
            </div>

            {students.length > 0 ? (
              <div className="cp-classes-search-row">
                <div className="cp-search-box">
                  <Search size={17} className="cp-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="cp-input cp-search-input"
                    placeholder="搜索英文名、中文名、学号或宠物名"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label="搜索本班学生"
                  />
                  {query !== '' ? (
                    <button
                      type="button"
                      className="cp-search-clear"
                      aria-label="清空搜索"
                      onClick={() => setQuery('')}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {checkedCount > 0 ? (
              <div className="cp-bulk-bar" role="region" aria-label="批量操作">
                <span className="cp-bulk-bar-count">
                  <CheckSquare size={15} aria-hidden="true" />
                  已选 <strong>{checkedCount}</strong> 人
                </span>
                <div className="cp-bulk-bar-actions">
                  <button
                    type="button"
                    className="cp-btn cp-btn-secondary cp-btn-sm"
                    onClick={() => {
                      setBatchPetError(null);
                      setBatchRandomOpen(true);
                    }}
                  >
                    <Dices size={15} aria-hidden="true" />
                    随机换宠物
                  </button>
                  <button type="button" className="cp-btn cp-btn-secondary cp-btn-sm" onClick={openBatchChoose}>
                    <PawPrint size={15} aria-hidden="true" />
                    指定宠物
                  </button>
                  <button
                    type="button"
                    className="cp-btn cp-btn-ghost cp-btn-sm"
                    onClick={() => setCheckedIds(new Set())}
                  >
                    取消选择
                  </button>
                </div>
              </div>
            ) : null}

            {students.length === 0 ? (
              <div className="cp-card cp-empty">
                <div className="cp-empty-icon">
                  <UserPlus size={22} aria-hidden="true" />
                </div>
                <h3>{deletedStudents.length > 0 ? '当前没有在读学生' : '这个班还没有学生'}</h3>
                <p>
                  {deletedStudents.length > 0
                    ? '可以在下方「已删除学生」中恢复，或直接添加新学生。'
                    : '单个添加学生，或从 Excel / 聊天记录粘贴名单批量添加；宠物可随机分配，也可以手动指定。'}
                </p>
                <div className="cp-empty-actions">
                  <button
                    type="button"
                    className="cp-btn cp-btn-primary"
                    onClick={() => setAddDialog({ tab: 'single' })}
                  >
                    <UserPlus size={16} aria-hidden="true" />
                    添加学生
                  </button>
                  <button
                    type="button"
                    className="cp-btn cp-btn-secondary"
                    onClick={() => setAddDialog({ tab: 'bulk' })}
                  >
                    <ClipboardPaste size={16} aria-hidden="true" />
                    批量粘贴
                  </button>
                </div>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="cp-card cp-empty">
                <div className="cp-empty-icon">
                  <Search size={22} aria-hidden="true" />
                </div>
                <h3>没有找到匹配「{query.trim()}」的学生</h3>
                <p>可以按英文名、中文名、学号或宠物名搜索。</p>
                <div className="cp-empty-actions">
                  <button type="button" className="cp-btn cp-btn-secondary" onClick={() => setQuery('')}>
                    清空搜索
                  </button>
                </div>
              </div>
            ) : (
              <div className="cp-card cp-card-flush cp-student-card">
                <div className="cp-student-list-head">
                  <span className="cp-student-check-col">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      ref={(element) => {
                        if (element) element.indeterminate = someChecked;
                      }}
                      onChange={toggleAllChecked}
                      aria-label="全选本班学生"
                      title="全选 / 取消全选本班学生"
                    />
                  </span>
                  <span>排序</span>
                  <span>学生</span>
                  <span>宠物（点击更换）</span>
                  <span>等级 / 成长值</span>
                  <span className="cp-student-actions-col">操作</span>
                </div>
                <ul className="cp-student-list">
                  {filteredStudents.map((student) => {
                    const index = orderIndex.get(student.id) ?? 0;
                    const progress = levelProgress(student.growth, thresholds);
                    const checked = checkedIds.has(student.id);
                    const isDragging = draggingId === student.id;
                    const isDropTarget = dropTargetId === student.id;
                    const subParts = [
                      student.chineseName?.trim() ?? '',
                      student.studentNo?.trim() ? `学号 ${student.studentNo.trim()}` : '',
                    ].filter((part) => part !== '');
                    return (
                      <li
                        key={student.id}
                        className={`cp-student-row${checked ? ' is-checked' : ''}${isDragging ? ' is-dragging' : ''}${
                          isDropTarget ? ' is-drop-target' : ''
                        }`}
                        onDragOver={(event) => rowDragOver(event, student.id)}
                        onDragLeave={(event) => rowDragLeave(event, student.id)}
                        onDrop={(event) => rowDrop(event, student.id)}
                      >
                        <label className="cp-student-check-col">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleChecked(student.id)}
                            aria-label={`选择 ${student.englishName}`}
                          />
                        </label>

                        <div className="cp-student-sort">
                          <span className="cp-drag-handle" draggable onDragStart={(event) => handleDragStart(event, student.id)} onDragEnd={handleDragEnd} role="img" aria-label={`拖动 ${student.englishName} 排序，或拖到左侧其它班级`} title="按住拖动：班内排序；拖到左侧班级：跨班移动">
                            <GripVertical size={16} aria-hidden="true" />
                          </span>
                          <span className="cp-order-index" title={`当前第 ${index + 1} 位`}>
                            {index + 1}
                          </span>
                          <button
                            type="button"
                            className="cp-icon-btn cp-icon-btn-sm"
                            onClick={() => moveBy(student.id, -1)}
                            disabled={index <= 0}
                            aria-label={`上移 ${student.englishName}`}
                            title="上移"
                          >
                            <ArrowUp size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="cp-icon-btn cp-icon-btn-sm"
                            onClick={() => moveBy(student.id, 1)}
                            disabled={index >= students.length - 1}
                            aria-label={`下移 ${student.englishName}`}
                            title="下移"
                          >
                            <ArrowDown size={15} aria-hidden="true" />
                          </button>
                        </div>

                        <div className="cp-student-name">
                          <strong title={student.englishName}>{student.englishName}</strong>
                          <div className="cp-student-sub">{subParts.length > 0 ? subParts.join(' · ') : '—'}</div>
                        </div>

                        <button
                          type="button"
                          className="cp-student-pet"
                          onClick={() => setPetTarget(student)}
                          title={`点击更换「${student.englishName}」的宠物`}
                          aria-label={`${student.englishName} 的宠物：${petNameOf(student.petId)}，点击更换`}
                        >
                          <PetAvatar petId={student.petId} level={progress.level} size="sm" alt="" />
                          <span className="cp-student-pet-text">
                            <strong>{petNameOf(student.petId)}</strong>
                          </span>
                          <ArrowLeftRight size={14} className="cp-student-pet-hint-icon" aria-hidden="true" />
                          <span className="cp-student-pet-hover-label" aria-hidden="true">
                            更换
                          </span>
                        </button>

                        <div className="cp-student-growth">
                          <div className="cp-student-growth-top">
                            <span className={`cp-badge cp-student-lv${progress.isMax ? ' is-max' : ' cp-badge-primary'}`}>
                              Lv.{progress.level}
                            </span>
                            <GrowthLadder
                              level={progress.level}
                              maxLevel={thresholds.length}
                              progress={ladderFill(progress)}
                              size="md"
                              tone={progress.isMax ? 'max' : 'default'}
                              className="cp-student-ladder"
                            />
                          </div>
                          <span className="cp-student-growth-hint">
                            {progress.isMax
                              ? `成长值 ${student.growth} · 已满级`
                              : `成长值 ${student.growth} · 再 +${progress.remaining} 升级`}
                          </span>
                        </div>

                        <div className="cp-student-actions">
                          <button
                            type="button"
                            className="cp-icon-btn"
                            onClick={() => setEditTarget(student)}
                            aria-label={`编辑 ${student.englishName}`}
                            title="编辑资料 / 更换宠物 / 改班级"
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="cp-icon-btn"
                            onClick={() => setMoveTarget(student)}
                            aria-label={`移动 ${student.englishName} 到其它班级`}
                            title="移动到其它班级"
                          >
                            <ArrowRightLeft size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="cp-icon-btn is-danger"
                            onClick={() => setDeleteStudentTarget(student)}
                            aria-label={`删除 ${student.englishName}`}
                            title="删除学生"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {deletedStudents.length > 0 ? (
              <section className="cp-card cp-card-flush cp-deleted-panel" aria-label="已删除学生">
                <button
                  type="button"
                  className="cp-deleted-toggle"
                  onClick={() => setShowDeleted((value) => !value)}
                  aria-expanded={showDeleted}
                  aria-controls="cp-deleted-list"
                >
                  <span className="cp-deleted-title">
                    <UserX size={16} aria-hidden="true" />
                    已删除学生（{deletedStudents.length}）
                  </span>
                  <span className="cp-deleted-toggle-text">
                    {showDeleted ? '收起' : '展开恢复'}
                    {showDeleted ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                  </span>
                </button>
                {showDeleted ? (
                  <div id="cp-deleted-list">
                    <p className="cp-deleted-hint">
                      已删除学生不参与计分与大屏；恢复后会追加到名单末尾，原成长值与宠物保留。若本班已有同名学生，需先改名或处理重名。
                    </p>
                    <ul className="cp-deleted-list">
                      {deletedStudents.map((student) => {
                        const lv = levelProgress(student.growth, thresholds).level;
                        const referenced = referencedStudentIds.has(student.id);
                        return (
                          <li key={student.id} className="cp-deleted-row">
                            <PetAvatar petId={student.petId} level={lv} size="xs" alt="" />
                            <div className="cp-deleted-text">
                              <strong>{student.englishName}</strong>
                              <span>
                                {student.chineseName ? `${student.chineseName} · ` : ''}
                                {student.studentNo ? `学号 ${student.studentNo} · ` : ''}
                                Lv.{lv} · 成长值 {student.growth}
                              </span>
                            </div>
                            <div className="cp-deleted-row-actions">
                              {!referenced ? (
                                <button
                                  type="button"
                                  className="cp-btn cp-btn-danger-ghost cp-btn-sm"
                                  onClick={() => setDeleteStudentTarget(student)}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                  彻底删除
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="cp-btn cp-btn-secondary cp-btn-sm"
                                onClick={() => void handleRestore(student)}
                              >
                                <RotateCcw size={14} aria-hidden="true" />
                                恢复
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        </div>
      )}

      {/* 弹窗 */}
      <ClassFormDialog
        open={classForm !== null}
        mode={classForm?.mode ?? 'create'}
        classRoom={classForm?.classRoom ?? null}
        onClose={() => setClassForm(null)}
        onCreated={handleClassCreated}
      />
      <DeleteClassDialog
        open={deleteClassTarget !== null}
        classRoom={deleteClassTarget}
        activeCount={deleteClassCounts.active}
        totalCount={deleteClassCounts.total}
        onClose={() => setDeleteClassTarget(null)}
        onDeleted={handleClassDeleted}
      />
      <AddStudentDialog
        open={addDialog !== null}
        initialTab={addDialog?.tab ?? 'single'}
        classRoom={currentClass}
        students={students}
        onClose={() => setAddDialog(null)}
      />
      <EditStudentDialog
        open={editTarget !== null}
        student={editTarget}
        classes={classes}
        level={editTarget ? levelProgress(editTarget.growth, thresholds).level : 1}
        onClose={() => setEditTarget(null)}
      />
      <MoveStudentDialog
        open={moveTarget !== null}
        student={moveTarget}
        classes={classes}
        onClose={() => setMoveTarget(null)}
      />
      <DeleteStudentDialog
        open={deleteStudentTarget !== null}
        student={deleteStudentTarget}
        referenced={deleteReferenced}
        onClose={() => setDeleteStudentTarget(null)}
      />
      <SinglePetDialog
        open={petTarget !== null}
        student={petTarget}
        level={petTarget ? levelProgress(petTarget.growth, thresholds).level : 1}
        onClose={() => setPetTarget(null)}
      />
      <BatchRandomPetDialog
        open={batchRandomOpen}
        students={checkedStudents}
        onClose={() => setBatchRandomOpen(false)}
      />
      <PetPickerModal
        open={batchChooseOpen}
        title={`为已选 ${checkedCount} 名学生指定宠物`}
        description="这些学生的宠物都会换成下面选中的这一只；成长值、等级与历史记录不变。"
        initialPetId={null}
        level={1}
        confirmLabel="确认指定"
        busy={batchPetBusy}
        error={batchPetError}
        onCancel={() => {
          if (batchPetBusy) return;
          setBatchChooseOpen(false);
          setBatchPetError(null);
        }}
        onConfirm={(petId) => void handleBatchChooseConfirm(petId)}
      />
    </div>
  );
}
