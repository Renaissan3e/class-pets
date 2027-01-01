/**
 * 设置 → 加减分规则库（通用规则库）：
 *  - 顶栏（标题 + 「共 N 条」 + 恢复默认规则库 / 新建规则）+ 一行 helper 说明；
 *  - 只展示通用规则库（scope='all'），按分类分组；每行：名称/别名 + 分值徽章 + 元信息 + 操作；
 *  - 行操作：同分类上移 / 下移（rule.reorder）、编辑、删除（rule.delete：物理删除并联动移除
 *    来源为它的班级规则副本；历史批次保留）；
 *  - 新建 / 编辑（RuleEditorModal，作用于通用库）、恢复默认规则库（rule.resetDefaults）。
 * 弹窗经 Modal.tsx 薄封装使用共享 Dialog。
 */
import { useMemo, useState, type ReactElement } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Info,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_RULE_ID_SET,
  createDefaultRules,
  type Rule,
  type RuleDeleteData,
  type RuleResetData,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { libraryRules } from '../../store/selectors';
import { Modal } from './Modal';
import { RuleEditorModal } from './RuleEditorModal';
import { categoryTone, ruleSignedLabel } from './ruleMeta';

type ConfirmState = { kind: 'delete'; rule: Rule } | { kind: 'reset' };

const DEFAULT_RULE_COUNT = createDefaultRules().length;

interface PointsBadge {
  text: string;
  className: string;
}

function pointsBadgeOf(rule: Rule): PointsBadge {
  const manual = rule.manual;
  if (manual !== null && manual.enabled) {
    return {
      text: ruleSignedLabel(manual),
      className: `cp-badge cp-set-rule-points ${manual.direction === 'add' ? 'is-add' : 'is-deduct'}`,
    };
  }
  return { text: '不可手动', className: 'cp-badge cp-badge-neutral cp-set-rule-points is-off' };
}

export function RulesSection() {
  const snapshot = useAppStore((state) => state.snapshot);
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const [editor, setEditor] = useState<{ rule: Rule | null } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const ordered = useMemo<Rule[]>(() => (snapshot ? libraryRules(snapshot) : []), [snapshot]);

  const groups = useMemo(() => {
    const categories: string[] = ['学习类指标', '行为类指标', '健康类指标'];
    for (const rule of ordered) {
      if (!categories.includes(rule.category)) categories.push(rule.category);
    }
    return categories
      .map((category) => ({ category, rules: ordered.filter((rule) => rule.category === category) }))
      .filter((group) => group.rules.length > 0);
  }, [ordered]);

  const usedClassCount = useMemo(() => {
    if (!snapshot || confirm === null || confirm.kind !== 'delete') return 0;
    const scopes = new Set<string>();
    for (const rule of snapshot.rules) {
      if (rule.scope !== 'all' && rule.sourceRuleId === confirm.rule.id) scopes.add(rule.scope);
    }
    return scopes.size;
  }, [snapshot, confirm]);

  if (!snapshot) return null;

  const nextSortOrder = ordered.reduce((max, rule) => Math.max(max, rule.sortOrder), 0) + 1;

  async function moveRule(rule: Rule, direction: -1 | 1): Promise<void> {
    // 只在同分类的通用规则之间移动
    const from = ordered.findIndex((item) => item.id === rule.id);
    if (from < 0) return;
    let to = from + direction;
    while (to >= 0 && to < ordered.length && ordered[to]!.category !== rule.category) to += direction;
    if (to < 0 || to >= ordered.length) return;
    const otherId = ordered[to]!.id;
    const ids = ordered.map((item) => item.id);
    const i = ids.indexOf(rule.id);
    const j = ids.indexOf(otherId);
    if (i < 0 || j < 0) return;
    const tmp = ids[i]!;
    ids[i] = ids[j]!;
    ids[j] = tmp;
    const result = await dispatch({ type: 'rule.reorder', orderedIds: ids });
    if (!result.ok) showToast({ message: result.message, tone: 'error' });
  }

  async function handleConfirm(): Promise<void> {
    if (confirm === null || confirmBusy) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      if (confirm.kind === 'delete') {
        const target = confirm.rule;
        const result = await dispatch<RuleDeleteData>({ type: 'rule.delete', ruleId: target.id });
        if (!result.ok) {
          setConfirmError(result.message);
          showToast({ message: result.message, tone: 'error' });
          return;
        }
        setConfirm(null);
        const affected = result.data.affectedClassIds.length;
        showToast({
          message:
            affected > 0
              ? `已删除规则「${target.name}」，并从 ${affected} 个班级中移除`
              : `已删除规则「${target.name}」`,
          tone: 'success',
        });
      } else {
        const result = await dispatch<RuleResetData>({ type: 'rule.resetDefaults' });
        if (!result.ok) {
          setConfirmError(result.message);
          showToast({ message: result.message, tone: 'error' });
          return;
        }
        setConfirm(null);
        const extras: string[] = [];
        if (result.data.removedCustom > 0) extras.push(`移除自定义规则 ${result.data.removedCustom} 条`);
        if (result.data.removedClassRules > 0) extras.push(`同步移除班级副本 ${result.data.removedClassRules} 条`);
        showToast({
          message: `已恢复默认规则库（通用规则 ${DEFAULT_RULE_COUNT} 条）${extras.length > 0 ? `；${extras.join('，')}` : ''}`,
          tone: 'success',
          durationMs: 6000,
        });
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setConfirmError(message);
      showToast({ message, tone: 'error' });
    } finally {
      setConfirmBusy(false);
    }
  }

  function openDeleteConfirm(rule: Rule): void {
    setConfirmError(null);
    setConfirm({ kind: 'delete', rule });
  }

  function renderRuleRow(rule: Rule, indexInGroup: number, groupLength: number): ReactElement {
    const isDefaultId = DEFAULT_RULE_ID_SET.has(rule.id);
    const badge = pointsBadgeOf(rule);
    return (
      <article
        key={rule.id}
        className="cp-set-rule"
        aria-label={rule.name}
        title={isDefaultId ? `固定 id：${rule.id}` : `自定义规则 · id：${rule.id}`}
      >
        <div className="cp-set-rule-main">
          <div className="cp-set-rule-title">
            <strong className="cp-set-rule-name">{rule.name}</strong>
          </div>
          {rule.aliases.length > 0 ? (
            <span className="cp-set-rule-aliases">别名：{rule.aliases.join('、')}</span>
          ) : null}
        </div>

        <span className={badge.className} title={rule.manual?.enabled ? '手动加减分分值' : '不提供手动加减分'}>
          {badge.text}
        </span>

        <div className="cp-set-rule-meta">
          <span>通用</span>
          <span className="cp-set-rule-meta-sep" aria-hidden="true">
            ·
          </span>
          <span>排序 {rule.sortOrder}</span>
        </div>

        <div className="cp-set-rule-actions">
          <button
            type="button"
            className="cp-icon-btn cp-icon-btn-sm"
            title="上移"
            aria-label={`上移规则 ${rule.name}`}
            disabled={indexInGroup === 0}
            onClick={() => void moveRule(rule, -1)}
          >
            <ArrowUp size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cp-icon-btn cp-icon-btn-sm"
            title="下移"
            aria-label={`下移规则 ${rule.name}`}
            disabled={indexInGroup === groupLength - 1}
            onClick={() => void moveRule(rule, 1)}
          >
            <ArrowDown size={15} aria-hidden="true" />
          </button>
          <button type="button" className="cp-btn cp-btn-ghost is-accent cp-btn-sm" onClick={() => setEditor({ rule })}>
            <Pencil size={14} aria-hidden="true" />
            编辑
          </button>
          <button
            type="button"
            className="cp-btn cp-btn-danger-ghost cp-btn-sm"
            onClick={() => openDeleteConfirm(rule)}
          >
            <Trash2 size={14} aria-hidden="true" />
            删除
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="cp-set-stack">
      <div className="cp-set-rules-head">
        <div>
          <h3 className="cp-set-section-title">加减分规则库</h3>
          <p className="cp-set-rules-count">共 {ordered.length} 条</p>
        </div>
        <div className="cp-set-toolbar-actions">
          <button
            type="button"
            className="cp-btn cp-btn-secondary cp-btn-sm"
            onClick={() => {
              setConfirmError(null);
              setConfirm({ kind: 'reset' });
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            恢复默认规则库
          </button>
          <button type="button" className="cp-btn cp-btn-primary cp-btn-sm" onClick={() => setEditor({ rule: null })}>
            <Plus size={16} aria-hidden="true" />
            新建规则
          </button>
        </div>
      </div>

      <p className="cp-helper cp-set-rules-helper">
        <Info size={14} aria-hidden="true" />
        <span>这里是通用规则库；各班可在加减分页「管理规则」中选用并修改，班级内的修改只影响该班。</span>
      </p>

      {groups.length === 0 ? (
        <section className="cp-card cp-empty">
          <h3>规则库为空</h3>
          <p>点击「恢复默认规则库」载入 {DEFAULT_RULE_COUNT} 条默认规则，或「新建规则」创建自定义规则。</p>
        </section>
      ) : (
        groups.map((group) => {
          const tone = categoryTone(group.category);
          return (
            <section key={group.category} className="cp-set-rule-group" aria-label={`${group.category}规则`}>
              <header className="cp-set-rule-group-head">
                <span className={`cp-set-cat-dot is-${tone}`} aria-hidden="true" />
                <h4>{group.category}</h4>
                <span className="cp-count">{group.rules.length}</span>
              </header>
              <div className="cp-card cp-card-flush cp-set-rule-list">
                {group.rules.map((rule, indexInGroup) =>
                  renderRuleRow(rule, indexInGroup, group.rules.length),
                )}
              </div>
            </section>
          );
        })
      )}

      {editor !== null ? (
        <RuleEditorModal
          rule={editor.rule}
          nextSortOrder={nextSortOrder}
          onClose={() => setEditor(null)}
        />
      ) : null}

      {confirm !== null ? (
        <Modal
          open
          onClose={() => {
            if (!confirmBusy) setConfirm(null);
          }}
          busy={confirmBusy}
          size="sm"
          tone={confirm.kind === 'delete' ? 'danger' : 'default'}
          icon={
            confirm.kind === 'delete' ? (
              <Trash2 size={18} aria-hidden="true" />
            ) : (
              <RotateCcw size={18} aria-hidden="true" />
            )
          }
          iconTone={confirm.kind === 'delete' ? 'danger' : 'default'}
          title={confirm.kind === 'delete' ? `删除通用规则「${confirm.rule.name}」？` : '恢复默认规则库？'}
          footer={
            <>
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={confirmBusy}
                data-autofocus
                onClick={() => setConfirm(null)}
              >
                取消
              </button>
              <button
                type="button"
                className={`cp-btn ${confirm.kind === 'delete' ? 'cp-btn-danger' : 'cp-btn-primary'}`}
                disabled={confirmBusy}
                aria-busy={confirmBusy}
                onClick={() => void handleConfirm()}
              >
                {confirmBusy ? <span className="cp-spinner" aria-hidden="true" /> : null}
                {confirmBusy ? '正在处理…' : confirm.kind === 'delete' ? '确认删除' : '确认恢复默认'}
              </button>
            </>
          }
        >
          {confirmError !== null ? (
            <div className="cp-form-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{confirmError}</span>
            </div>
          ) : null}
          {confirm.kind === 'delete' ? (
            <div className="cp-set-stack-sm">
              <p>将从通用规则库中移除规则「{confirm.rule.name}」。</p>
              <p>
                {usedClassCount > 0 ? (
                  <>
                    当前有 <strong>{usedClassCount}</strong> 个班级选用了该规则，确认后会从这些班级的规则库中一并移除。
                  </>
                ) : (
                  '如果已有班级选用了该规则，也会从这些班级的规则库中一并移除。'
                )}
              </p>
              <p className="cp-helper">历史批次记录保留，仍可查看与撤回。</p>
            </div>
          ) : (
            <div className="cp-set-stack-sm">
              <p>
                将把 {DEFAULT_RULE_COUNT} 条默认规则恢复为初始状态（名称、分类、分值、排序），并移除通用规则库中的自定义规则。
              </p>
              <ul className="cp-set-list">
                <li>默认规则恢复初始内容；各班已自行修改的规则副本保留。</li>
                <li>自定义通用规则移除，并同步移除各班的对应规则副本。</li>
                <li>历史批次记录保留，仍保留当时的分值快照。</li>
              </ul>
            </div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
