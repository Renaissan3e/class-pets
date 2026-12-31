/**
 * 设置 → 加减分规则（docs/ui-redesign-plan.md E.9）：
 *  - 顶栏（标题 + 计数 + 恢复默认规则库 / 新建规则）+ 一行 helper 说明；
 *  - 启用中的规则按分类分组，每组一张 cp-card cp-card-flush 紧凑列表（每行 ≥48px；名称 + 分值徽章 + 元信息 + 操作）；
 *    列表不暴露固定规则 id（放到 title 与编辑弹窗中）；
 *  - 已停用规则折叠进 <details class="cp-set-archived">，行内提供 启用 / 编辑 /（自定义）删除；
 *  - 新建 / 编辑（RuleEditorModal）、上移 / 下移（rule.reorder）、停用 / 启用（rule.update archived）、
 *    删除自定义规则（rule.delete：被引用时 core 只停用，界面按返回值提示）、恢复默认规则库（rule.resetDefaults）。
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
  type Rule,
  type RuleDeleteData,
  type RuleResetData,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { activeClasses } from '../../store/selectors';
import { Modal } from './Modal';
import { RuleEditorModal, type RuleClassOption } from './RuleEditorModal';
import { categoryTone, ruleSignedLabel } from './ruleMeta';

type ConfirmState = { kind: 'delete'; rule: Rule } | { kind: 'reset' };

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

  const ordered = useMemo(() => {
    if (!snapshot) return [] as Rule[];
    return [...snapshot.rules].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  }, [snapshot]);

  const groups = useMemo(() => {
    if (!snapshot) return [] as { category: string; rules: Rule[] }[];
    const activeRules = ordered.filter((rule) => !rule.archived);
    const categories: string[] = ['学习类指标', '行为类指标', '健康类指标'];
    for (const rule of activeRules) {
      if (!categories.includes(rule.category)) categories.push(rule.category);
    }
    return categories
      .map((category) => ({ category, rules: activeRules.filter((rule) => rule.category === category) }))
      .filter((group) => group.rules.length > 0);
  }, [ordered, snapshot]);

  const archivedRules = useMemo(() => ordered.filter((rule) => rule.archived), [ordered]);

  const classOptions = useMemo<RuleClassOption[]>(() => {
    if (!snapshot) return [];
    const active = activeClasses(snapshot).map((item) => ({ id: item.id, name: item.name, archived: false }));
    const archived = snapshot.classes
      .filter((item) => item.archived === true)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'))
      .map((item) => ({ id: item.id, name: item.name, archived: true }));
    return [...active, ...archived];
  }, [snapshot]);

  const classNames = useMemo(() => {
    const map = new Map<string, string>();
    if (snapshot) for (const item of snapshot.classes) map.set(item.id, item.name);
    return map;
  }, [snapshot]);

  if (!snapshot) return null;

  const activeCount = snapshot.rules.filter((rule) => !rule.archived).length;
  const archivedCount = snapshot.rules.length - activeCount;
  const nextSortOrder = ordered.reduce((max, rule) => Math.max(max, rule.sortOrder), 0) + 1;

  function scopeLabel(scope: string): string {
    if (scope === 'all') return '全部班级';
    const name = classNames.get(scope);
    return name !== undefined ? name : `未知班级（${scope}）`;
  }

  async function moveRule(rule: Rule, direction: -1 | 1): Promise<void> {
    // 只在「启用中」的同分类规则之间移动（已停用规则折叠在详情里，不参与上移 / 下移）
    const activeOrdered = ordered.filter((item) => !item.archived);
    const from = activeOrdered.findIndex((item) => item.id === rule.id);
    if (from < 0) return;
    let to = from + direction;
    while (to >= 0 && to < activeOrdered.length && activeOrdered[to]!.category !== rule.category) to += direction;
    if (to < 0 || to >= activeOrdered.length) return;
    const otherId = activeOrdered[to]!.id;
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

  async function toggleArchived(rule: Rule): Promise<void> {
    const result = await dispatch({
      type: 'rule.update',
      ruleId: rule.id,
      patch: { archived: !rule.archived },
    });
    if (!result.ok) {
      showToast({ message: result.message, tone: 'error' });
      return;
    }
    showToast({
      message: rule.archived ? `已启用规则「${rule.name}」` : `已停用规则「${rule.name}」`,
      tone: 'success',
    });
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
        showToast({
          message: result.data.archived
            ? `规则「${target.name}」已被历史批次引用，已停用并保留记录`
            : `已删除自定义规则「${target.name}」`,
          tone: result.data.archived ? 'info' : 'success',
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
        if (result.data.removedCustom > 0) extras.push(`移除 ${result.data.removedCustom} 条未被引用的自定义规则`);
        if (result.data.archivedCustom > 0) extras.push(`${result.data.archivedCustom} 条被引用的自定义规则已保留并停用`);
        showToast({
          message: `已恢复默认规则库（共 ${result.data.total} 条）${extras.length > 0 ? `：${extras.join('，')}` : ''}`,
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

  function renderRuleRow(rule: Rule, options: { archived: boolean; indexInGroup?: number; groupLength?: number }): ReactElement {
    const isDefaultId = DEFAULT_RULE_ID_SET.has(rule.id);
    const badge = pointsBadgeOf(rule);
    const { archived } = options;
    return (
      <article
        key={rule.id}
        className={`cp-set-rule${archived ? ' is-archived' : ''}`}
        aria-label={rule.name}
        title={isDefaultId ? `固定 id：${rule.id}` : '自定义规则'}
      >
        <div className="cp-set-rule-main">
          <div className="cp-set-rule-title">
            <strong className="cp-set-rule-name">{rule.name}</strong>
            {archived ? <span className="cp-badge cp-badge-neutral cp-set-rule-archived-tag">已停用</span> : null}
          </div>
          {rule.aliases.length > 0 ? (
            <span className="cp-set-rule-aliases">别名：{rule.aliases.join('、')}</span>
          ) : null}
        </div>

        <span className={badge.className} title={rule.manual?.enabled ? '手动加减分分值' : '不提供手动加减分'}>
          {badge.text}
        </span>

        <div className="cp-set-rule-meta">
          <span>{archived ? rule.category : scopeLabel(rule.scope)}</span>
          <span className="cp-set-rule-meta-sep" aria-hidden="true">
            ·
          </span>
          <span>{archived ? scopeLabel(rule.scope) : `排序 ${rule.sortOrder}`}</span>
          {archived ? (
            <>
              <span className="cp-set-rule-meta-sep" aria-hidden="true">
                ·
              </span>
              <span>排序 {rule.sortOrder}</span>
            </>
          ) : null}
        </div>

        <div className="cp-set-rule-actions">
          {archived ? (
            <>
              <button
                type="button"
                className="cp-btn cp-btn-ghost is-accent cp-btn-sm"
                onClick={() => void toggleArchived(rule)}
              >
                启用
              </button>
              <button type="button" className="cp-btn cp-btn-ghost cp-btn-sm" onClick={() => setEditor({ rule })}>
                <Pencil size={14} aria-hidden="true" />
                编辑
              </button>
              {!isDefaultId ? (
                <button
                  type="button"
                  className="cp-btn cp-btn-danger-ghost cp-btn-sm"
                  onClick={() => openDeleteConfirm(rule)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  删除
                </button>
              ) : null}
            </>
          ) : (
            <>
              <button
                type="button"
                className="cp-icon-btn cp-icon-btn-sm"
                title="上移"
                aria-label={`上移规则 ${rule.name}`}
                disabled={options.indexInGroup === 0}
                onClick={() => void moveRule(rule, -1)}
              >
                <ArrowUp size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="cp-icon-btn cp-icon-btn-sm"
                title="下移"
                aria-label={`下移规则 ${rule.name}`}
                disabled={options.indexInGroup === (options.groupLength ?? 1) - 1}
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
                className="cp-btn cp-btn-ghost cp-btn-sm cp-set-rule-stop"
                onClick={() => void toggleArchived(rule)}
              >
                停用
              </button>
              {!isDefaultId ? (
                <button
                  type="button"
                  className="cp-btn cp-btn-danger-ghost cp-btn-sm"
                  onClick={() => openDeleteConfirm(rule)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  删除
                </button>
              ) : null}
            </>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="cp-set-stack">
      <div className="cp-set-rules-head">
        <div>
          <h3 className="cp-set-section-title">加减分规则库</h3>
          <p className="cp-set-rules-count">
            共 {snapshot.rules.length} 条 · 启用 {activeCount} · 停用 {archivedCount}
          </p>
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
        <span>停用后规则不再出现在加减分操作台；历史批次仍保留当时的分值与规则名。删除有引用的自定义规则会自动改为停用。</span>
      </p>

      {groups.length === 0 && archivedRules.length === 0 ? (
        <section className="cp-card cp-empty">
          <h3>规则库为空</h3>
          <p>可以点击「恢复默认规则库」载入 15 条默认规则，或点击「新建规则」创建第一条自定义规则。</p>
        </section>
      ) : (
        <>
          {groups.length === 0 ? <p className="cp-helper">当前没有启用中的规则，可在下方「已停用规则」中重新启用。</p> : null}

          {groups.map((group) => {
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
                    renderRuleRow(rule, { archived: false, indexInGroup, groupLength: group.rules.length }),
                  )}
                </div>
              </section>
            );
          })}

          {archivedRules.length > 0 ? (
            <details className="cp-set-archived">
              <summary>已停用规则（{archivedRules.length}）</summary>
              <div className="cp-card cp-card-flush cp-set-rule-list cp-set-archived-list">
                {archivedRules.map((rule) => renderRuleRow(rule, { archived: true }))}
              </div>
            </details>
          ) : null}
        </>
      )}

      {editor !== null ? (
        <RuleEditorModal
          rule={editor.rule}
          classes={classOptions}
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
          title={confirm.kind === 'delete' ? `删除自定义规则「${confirm.rule.name}」？` : '恢复默认规则库？'}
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
              <p>
                将删除规则「{confirm.rule.name}」。如果该规则已被历史批次引用，会将其
                <strong>停用并保留记录</strong>
                （历史仍可读），不会物理删除。
              </p>
              <p className="cp-helper">删除后无法在规则库中重新启用；如需保留，请改用「停用」。</p>
            </div>
          ) : (
            <div className="cp-set-stack-sm">
              <p>将把 15 条默认规则恢复为初始状态（名称、分类、分值、排序、启用状态），并重置当前学期全部默认规则的自定义修改。</p>
              <ul className="cp-set-list">
                <li>未被任何批次引用的自定义规则：将被移除。</li>
                <li>已被引用的自定义规则：保留但停用，排在默认规则之后。</li>
                <li>历史批次不受影响，仍保留当时的分值快照。</li>
              </ul>
            </div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
