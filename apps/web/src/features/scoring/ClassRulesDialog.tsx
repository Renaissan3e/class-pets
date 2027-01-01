/**
 * 班级规则管理弹窗（加减分页「管理规则」）：
 *  - 本班规则：按分类展示当前班规则库（可手动规则即计分面板按钮）；支持上移/下移（同分类内，
 *    classRule.reorder）、编辑（ClassRuleEditorModal，classRule.update，仅影响本班）、移除（classRule.remove）、
 *    恢复规则库默认（按通用规则库当前可手动规则重建本班副本）；
 *  - 从通用规则库选用：列出通用规则库中所有 manual.enabled 规则（按分类分组），勾选即 classRule.add，
 *    取消勾选即 classRule.remove 本班对应副本；
 *  - 所有操作即时 dispatch 落库；错误以 Toast 提示；busy 期间禁用操作防连点。
 */
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Info,
  Pencil,
  RotateCcw,
  Settings2,
  Trash2,
} from 'lucide-react';
import type { CommandOutcome, Rule } from '@class-pets/core';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { classRulesOf, libraryRules } from '../../store/selectors';
import { categoryToneClass, groupRulesByCategory } from './scoringUtils';
import { ClassRuleEditorModal } from './ClassRuleEditorModal';
import './scoring.css';

export interface ClassRulesDialogProps {
  open: boolean;
  classId: string | null;
  className: string;
  onClose: () => void;
}

interface PointsBadge {
  text: string;
  className: string;
}

function pointsBadgeOf(rule: Rule): PointsBadge {
  const manual = rule.manual;
  if (manual !== null && manual.enabled) {
    return {
      text: manual.direction === 'add' ? `+${manual.points}` : `−${manual.points}`,
      className: `cp-badge cp-cls-points ${manual.direction === 'add' ? 'is-add' : 'is-deduct'}`,
    };
  }
  return { text: '不可手动', className: 'cp-badge cp-badge-neutral cp-cls-points is-off' };
}

function isEditedCopy(copy: Rule, source: Rule | undefined): boolean {
  if (!source) return true;
  if (copy.name !== source.name || copy.category !== source.category) return true;
  if (copy.aliases.join('\n') !== source.aliases.join('\n')) return true;
  const a = copy.manual;
  const b = source.manual;
  if (a === null && b === null) return false;
  if (a === null || b === null) return true;
  return a.enabled !== b.enabled || a.direction !== b.direction || a.points !== b.points;
}

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught);
}

export function ClassRulesDialog({ open, classId, className, onClose }: ClassRulesDialogProps) {
  const snapshot = useAppStore((state) => state.snapshot);
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const busyRef = useRef(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setResetOpen(false);
      setResetError(null);
    }
  }, [open]);

  useEffect(() => {
    setEditingId(null);
    setResetOpen(false);
    setResetError(null);
  }, [classId]);

  const library = useMemo<Rule[]>(() => (snapshot ? libraryRules(snapshot) : []), [snapshot]);
  const libraryById = useMemo(() => {
    const map = new Map<string, Rule>();
    for (const rule of library) map.set(rule.id, rule);
    return map;
  }, [library]);
  const libraryEligible = useMemo(
    () => library.filter((rule) => rule.manual !== null && rule.manual.enabled === true),
    [library],
  );
  const libraryGroups = useMemo(() => groupRulesByCategory(libraryEligible), [libraryEligible]);

  const classRules = useMemo<Rule[]>(
    () => (snapshot && classId !== null ? classRulesOf(snapshot, classId) : []),
    [snapshot, classId],
  );
  const classGroups = useMemo(() => groupRulesByCategory(classRules), [classRules]);
  const editingRule = editingId !== null ? classRules.find((rule) => rule.id === editingId) ?? null : null;

  const busy = busyKey !== null;

  if (!open) return null;

  async function showErrorToast(outcome: CommandOutcome<unknown>): Promise<void> {
    showToast({ message: outcome.ok ? '' : outcome.message, tone: 'error' });
  }

  async function toggleLibrary(libRule: Rule): Promise<void> {
    if (classId === null || busyRef.current) return;
    busyRef.current = true;
    setBusyKey(`toggle:${libRule.id}`);
    try {
      const linked = classRules.filter((rule) => rule.sourceRuleId === libRule.id);
      if (linked.length > 0) {
        let edited = false;
        for (const copy of linked) {
          edited = edited || isEditedCopy(copy, libRule);
          const result = await dispatch({ type: 'classRule.remove', ruleId: copy.id });
          if (!result.ok) {
            await showErrorToast(result);
            return;
          }
        }
        showToast({
          message: edited
            ? `已从本班移除规则「${libRule.name}」（本班修改一并移除）`
            : `已从本班移除规则「${libRule.name}」`,
          tone: 'success',
        });
      } else {
        const result = await dispatch({ type: 'classRule.add', classId, libraryRuleId: libRule.id });
        if (!result.ok) {
          await showErrorToast(result);
          return;
        }
        showToast({ message: `已加入本班规则「${libRule.name}」`, tone: 'success' });
      }
    } catch (caught) {
      showToast({ message: `操作失败：${errorText(caught)}`, tone: 'error' });
    } finally {
      busyRef.current = false;
      setBusyKey(null);
    }
  }

  async function removeClassRule(rule: Rule): Promise<void> {
    if (classId === null || busyRef.current) return;
    busyRef.current = true;
    setBusyKey(`remove:${rule.id}`);
    try {
      const source = rule.sourceRuleId !== undefined ? libraryById.get(rule.sourceRuleId) : undefined;
      const edited = rule.sourceRuleId !== undefined ? isEditedCopy(rule, source) : true;
      const result = await dispatch({ type: 'classRule.remove', ruleId: rule.id });
      if (!result.ok) {
        await showErrorToast(result);
        return;
      }
      showToast({
        message: edited
          ? `已从本班移除规则「${rule.name}」（本班修改一并移除）`
          : `已从本班移除规则「${rule.name}」`,
        tone: 'success',
      });
    } catch (caught) {
      showToast({ message: `操作失败：${errorText(caught)}`, tone: 'error' });
    } finally {
      busyRef.current = false;
      setBusyKey(null);
    }
  }

  async function moveClassRule(rule: Rule, direction: -1 | 1): Promise<void> {
    if (classId === null || busyRef.current) return;
    const group = classGroups.find((item) => item.category === rule.category);
    if (!group) return;
    const pos = group.rules.findIndex((item) => item.id === rule.id);
    const neighbor = group.rules[pos + direction];
    if (!neighbor) return;

    const ids = classRules.map((item) => item.id);
    const i = ids.indexOf(rule.id);
    const j = ids.indexOf(neighbor.id);
    if (i < 0 || j < 0) return;
    const tmp = ids[i]!;
    ids[i] = ids[j]!;
    ids[j] = tmp;

    busyRef.current = true;
    setBusyKey(`move:${rule.id}`);
    try {
      const result = await dispatch({ type: 'classRule.reorder', classId, orderedIds: ids });
      if (!result.ok) {
        await showErrorToast(result);
      }
    } catch (caught) {
      showToast({ message: `调整顺序失败：${errorText(caught)}`, tone: 'error' });
    } finally {
      busyRef.current = false;
      setBusyKey(null);
    }
  }

  async function handleResetConfirm(): Promise<void> {
    if (classId === null || busyRef.current) return;
    busyRef.current = true;
    setBusyKey('reset');
    setResetError(null);
    try {
      for (const rule of classRules) {
        const result = await dispatch({ type: 'classRule.remove', ruleId: rule.id });
        if (!result.ok) throw new Error(result.message);
      }
      for (const libRule of libraryEligible) {
        const result = await dispatch({ type: 'classRule.add', classId, libraryRuleId: libRule.id });
        if (!result.ok) throw new Error(result.message);
      }
      setResetOpen(false);
      showToast({ message: `已恢复本班默认规则（共 ${libraryEligible.length} 条）`, tone: 'success' });
    } catch (caught) {
      const message = errorText(caught);
      setResetError(message);
      showToast({ message: `恢复默认失败：${message}`, tone: 'error' });
    } finally {
      busyRef.current = false;
      setBusyKey(null);
    }
  }

  function renderClassRule(rule: Rule, indexInGroup: number, groupLength: number): ReactElement {
    const hasSource = rule.sourceRuleId !== undefined && rule.sourceRuleId !== '';
    const source = hasSource ? libraryById.get(rule.sourceRuleId as string) : undefined;
    const edited = hasSource ? isEditedCopy(rule, source) : false;
    const badge = pointsBadgeOf(rule);
    return (
      <article className="cp-cls-row" key={rule.id} aria-label={rule.name}>
        <div className="cp-cls-row-main">
          <strong className="cp-cls-row-name">{rule.name}</strong>
          {edited || !hasSource || rule.aliases.length > 0 ? (
            <span className="cp-cls-row-sub">
              {edited ? <span className="cp-badge cp-badge-neutral cp-cls-tag">已自定义</span> : null}
              {!hasSource ? <span className="cp-badge cp-badge-neutral cp-cls-tag">本班专属</span> : null}
              {rule.aliases.length > 0 ? (
                <span className="cp-cls-aliases">别名：{rule.aliases.join('、')}</span>
              ) : null}
            </span>
          ) : null}
        </div>

        <span className={badge.className} title={rule.manual?.enabled ? '手动加减分分值' : '不提供手动加减分'}>
          {badge.text}
        </span>

        <div className="cp-cls-actions">
          <button
            type="button"
            className="cp-icon-btn cp-icon-btn-sm"
            title="上移"
            aria-label={`上移规则 ${rule.name}`}
            disabled={busy || indexInGroup === 0}
            onClick={() => void moveClassRule(rule, -1)}
          >
            <ArrowUp size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cp-icon-btn cp-icon-btn-sm"
            title="下移"
            aria-label={`下移规则 ${rule.name}`}
            disabled={busy || indexInGroup === groupLength - 1}
            onClick={() => void moveClassRule(rule, 1)}
          >
            <ArrowDown size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-ghost is-accent cp-btn-sm"
            disabled={busy}
            onClick={() => setEditingId(rule.id)}
          >
            <Pencil size={14} aria-hidden="true" />
            编辑
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-danger-ghost cp-btn-sm"
            disabled={busy}
            onClick={() => void removeClassRule(rule)}
          >
            <Trash2 size={14} aria-hidden="true" />
            移除
          </button>
        </div>
      </article>
    );
  }

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        busy={busy}
        size="xl"
        icon={<Settings2 size={18} aria-hidden="true" />}
        title="管理本班规则"
        description={`当前班级：${className} · 本班规则 ${classRules.length} 条`}
        footer={
          <>
            <span className="cp-dialog-foot-note">修改即时保存，仅影响本班</span>
            <Link to="/settings" className="cp-btn cp-btn-ghost cp-btn-sm is-accent" onClick={onClose}>
              前往通用规则库
            </Link>
            <button type="button" className="cp-btn cp-btn-primary" onClick={onClose} disabled={busy}>
              完成
            </button>
          </>
        }
      >
        <div className="cp-cls-body">
          <section className="cp-cls-section" aria-label="本班规则">
            <div className="cp-cls-section-head">
              <h3>
                本班规则
                <span className="cp-cls-count">{classRules.length}</span>
              </h3>
              <button
                type="button"
                className="cp-btn cp-btn-secondary cp-btn-sm"
                disabled={busy}
                onClick={() => {
                  setResetError(null);
                  setResetOpen(true);
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                恢复规则库默认
              </button>
            </div>

            {classRules.length === 0 ? (
              <p className="cp-cls-empty">本班规则库为空，可在下方从通用规则库勾选加入。</p>
            ) : (
              classGroups.map((group) => {
                const tone = categoryToneClass(group.category);
                return (
                  <div className="cp-cls-group" key={group.category}>
                    <div className={`cp-cls-group-head ${tone}`}>
                      <span className="cp-cls-dot" aria-hidden="true" />
                      <h4>{group.category}</h4>
                      <span className="cp-cls-count">{group.rules.length}</span>
                    </div>
                    <div className="cp-cls-list">
                      {group.rules.map((rule, index) =>
                        renderClassRule(rule, index, group.rules.length),
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>

          <section className="cp-cls-section" aria-label="从通用规则库选用">
            <div className="cp-cls-section-head">
              <h3>
                从通用规则库选用
                <span className="cp-cls-count">{libraryEligible.length}</span>
              </h3>
            </div>
            <p className="cp-cls-note">
              <Info size={14} aria-hidden="true" />
              <span>勾选即加入本班，取消勾选即从本班移除；仅列出可手动加减分的通用规则。</span>
            </p>

            {libraryEligible.length === 0 ? (
              <p className="cp-cls-empty">
                通用规则库暂无可手动加减分的规则，请前往设置 → 加减分规则库添加。
              </p>
            ) : (
              libraryGroups.map((group) => {
                const tone = categoryToneClass(group.category);
                return (
                  <div className="cp-cls-group" key={group.category}>
                    <div className={`cp-cls-group-head ${tone}`}>
                      <span className="cp-cls-dot" aria-hidden="true" />
                      <h4>{group.category}</h4>
                      <span className="cp-cls-count">{group.rules.length}</span>
                    </div>
                    <div className="cp-cls-list">
                      {group.rules.map((libRule) => {
                        const checked = classRules.some((rule) => rule.sourceRuleId === libRule.id);
                        const badge = pointsBadgeOf(libRule);
                        const checkboxId = `cp-cls-lib-${classId ?? 'none'}-${libRule.id}`;
                        return (
                          <label
                            key={libRule.id}
                            htmlFor={checkboxId}
                            className={`cp-cls-row cp-cls-lib-row${checked ? ' is-checked' : ''}`}
                          >
                            <input
                              id={checkboxId}
                              type="checkbox"
                              className="cp-cls-checkbox"
                              checked={checked}
                              disabled={busy}
                              onChange={() => void toggleLibrary(libRule)}
                              aria-label={`${checked ? '从本班移除' : '加入本班'}：${libRule.name}`}
                            />
                            <span className="cp-cls-row-main">
                              <strong className="cp-cls-row-name">{libRule.name}</strong>
                              {libRule.aliases.length > 0 ? (
                                <span className="cp-cls-aliases">别名：{libRule.aliases.join('、')}</span>
                              ) : null}
                            </span>
                            <span className={badge.className}>{badge.text}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </div>
      </Dialog>

      {resetOpen ? (
        <Dialog
          open
          onClose={() => {
            if (busyRef.current) return;
            setResetOpen(false);
          }}
          busy={busyKey === 'reset'}
          size="sm"
          icon={<RotateCcw size={18} aria-hidden="true" />}
          iconTone="warning"
          title="恢复本班默认规则？"
          footer={
            <>
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={busyKey === 'reset'}
                data-autofocus
                onClick={() => setResetOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-btn-primary"
                disabled={busy}
                aria-busy={busyKey === 'reset'}
                onClick={() => void handleResetConfirm()}
              >
                {busyKey === 'reset' ? <span className="cp-spinner" aria-hidden="true" /> : null}
                {busyKey === 'reset' ? '正在恢复…' : '确认恢复默认'}
              </button>
            </>
          }
        >
          {resetError !== null ? (
            <div className="cp-form-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{resetError}</span>
            </div>
          ) : null}
          <div className="cp-cls-reset-body">
            <p>
              将按通用规则库当前可手动规则重新生成「{className}」的规则库（共 {libraryEligible.length} 条）：
              本班现有规则、排序与自定义修改会被清除；通用规则库和其他班级不受影响。
            </p>
            <p className="cp-helper">历史批次记录保留，仍可查看与撤回。</p>
          </div>
        </Dialog>
      ) : null}

      {editingRule !== null && classId !== null ? (
        <ClassRuleEditorModal
          rule={editingRule}
          className={className}
          onClose={() => setEditingId(null)}
        />
      ) : null}
    </>
  );
}
