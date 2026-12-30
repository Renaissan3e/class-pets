/**
 * 设置 → 加减分规则：
 *  - 按分类分组展示 snapshot.rules（含已停用 archived）；
 *  - 新建 / 编辑（RuleEditorModal）、上移 / 下移（rule.reorder）、启用 / 停用（rule.update archived）；
 *  - 删除自定义规则（rule.delete：被批次/模板引用或固定 id 时 core 只停用，界面按返回值提示）；
 *  - 恢复默认规则库（rule.resetDefaults，确认后显示移除/保留统计）。
 */
import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CircleHelp,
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
import { AUTO_TRIGGER_BY_RULE_ID, categoryTone, ruleSignedLabel } from './ruleMeta';

type ConfirmState = { kind: 'delete'; rule: Rule } | { kind: 'reset' };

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
    const categories: string[] = ['学习类指标', '行为类指标', '健康类指标'];
    for (const rule of ordered) {
      if (!categories.includes(rule.category)) categories.push(rule.category);
    }
    return categories
      .map((category) => ({ category, rules: ordered.filter((rule) => rule.category === category) }))
      .filter((group) => group.rules.length > 0);
  }, [ordered, snapshot]);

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
    const ids = ordered.map((item) => item.id);
    const from = ids.indexOf(rule.id);
    if (from < 0) return;
    let to = from + direction;
    while (to >= 0 && to < ordered.length && ordered[to]!.category !== rule.category) to += direction;
    if (to < 0 || to >= ordered.length) return;
    const tmp = ids[from]!;
    ids[from] = ids[to]!;
    ids[to] = tmp;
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
            ? `规则「${target.name}」已被历史批次或模板引用，已停用并保留记录`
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

  return (
    <div className="cp-set-stack">
      <section className="cp-card cp-card-compact cp-set-toolbar" aria-label="规则库概览">
        <div>
          <h3 className="cp-set-card-title">加减分规则库</h3>
          <p className="cp-set-hint">
            共 {snapshot.rules.length} 条规则：启用 {activeCount} 条 · 停用 {archivedCount} 条。自动导入按 9 个固定规则 id 匹配，改名、改分值、改分类都不影响触发。
          </p>
        </div>
        <div className="cp-set-toolbar-actions">
          <button
            type="button"
            className="cp-btn cp-btn-secondary"
            onClick={() => {
              setConfirmError(null);
              setConfirm({ kind: 'reset' });
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
            恢复默认规则库
          </button>
          <button type="button" className="cp-btn cp-btn-primary" onClick={() => setEditor({ rule: null })}>
            <Plus size={17} aria-hidden="true" />
            新建规则
          </button>
        </div>
      </section>

      <div className="cp-set-info">
        <CircleHelp size={16} aria-hidden="true" />
        <span>
          「停用」后规则不再出现在加减分面板，也不会被自动导入触发，但历史批次仍保留原规则名与分值；删除自定义规则时，若已被批次或模板引用，core 会自动改为停用而不是物理删除。
        </span>
      </div>

      {groups.length === 0 ? (
        <section className="cp-card cp-empty">
          <h3>规则库为空</h3>
          <p>可以点击「恢复默认规则库」载入 15 条默认规则，或点击「新建规则」创建第一条自定义规则。</p>
        </section>
      ) : (
        groups.map((group) => {
          const tone = categoryTone(group.category);
          return (
            <section key={group.category} className="cp-set-rule-group" aria-label={`${group.category}规则`}>
              <header className="cp-set-rule-group-head">
                <span className={`cp-set-cat-dot is-${tone}`} aria-hidden="true" />
                <h4>{group.category}</h4>
                <span className="cp-badge cp-badge-neutral">{group.rules.length} 条</span>
              </header>
              <div className="cp-set-rule-list">
                {group.rules.map((rule, indexInGroup) => {
                  const isDefaultId = DEFAULT_RULE_ID_SET.has(rule.id);
                  const trigger = AUTO_TRIGGER_BY_RULE_ID[rule.id];
                  const manual = rule.manual;
                  return (
                    <article
                      key={rule.id}
                      className={`cp-set-rule${rule.archived ? ' is-archived' : ''}`}
                      aria-label={rule.name}
                    >
                      <div className="cp-set-rule-main">
                        <div className="cp-set-rule-title">
                          <strong>{rule.name}</strong>
                          {rule.archived ? <span className="cp-badge cp-badge-neutral">已停用</span> : null}
                          {rule.autoImport ? <span className="cp-badge cp-badge-info">自动导入</span> : null}
                          {manual !== null && manual.enabled ? (
                            <span
                              className={`cp-badge ${manual.direction === 'add' ? 'cp-badge-success' : 'cp-badge-danger'}`}
                              title="手动加减分方向与分值"
                            >
                              手动 {ruleSignedLabel(manual)}
                            </span>
                          ) : (
                            <span className="cp-badge cp-badge-neutral" title="不提供手动加减分">
                              不可手动
                            </span>
                          )}
                          {manual !== null && !manual.enabled && rule.autoImport ? (
                            <span className="cp-badge cp-badge-primary" title="仅自动导入使用">
                              导入分值 {ruleSignedLabel(manual)}
                            </span>
                          ) : null}
                        </div>
                        <div className="cp-set-rule-meta">
                          <span>范围：{scopeLabel(rule.scope)}</span>
                          <span>排序：{rule.sortOrder}</span>
                          {rule.aliases.length > 0 ? <span>别名：{rule.aliases.join('、')}</span> : null}
                          {isDefaultId ? <code className="cp-set-rule-id">{rule.id}</code> : <span>自定义规则</span>}
                        </div>
                        {trigger !== undefined && !rule.archived ? (
                          <div className="cp-set-rule-trigger">自动触发：{trigger}</div>
                        ) : null}
                      </div>
                      <div className="cp-set-rule-actions">
                        <button
                          type="button"
                          className="cp-set-icon-btn"
                          title="上移"
                          aria-label={`上移规则 ${rule.name}`}
                          disabled={indexInGroup === 0}
                          onClick={() => void moveRule(rule, -1)}
                        >
                          <ArrowUp size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="cp-set-icon-btn"
                          title="下移"
                          aria-label={`下移规则 ${rule.name}`}
                          disabled={indexInGroup === group.rules.length - 1}
                          onClick={() => void moveRule(rule, 1)}
                        >
                          <ArrowDown size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="cp-btn cp-btn-ghost cp-btn-sm"
                          onClick={() => setEditor({ rule })}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          编辑
                        </button>
                        <button
                          type="button"
                          className="cp-btn cp-btn-ghost cp-btn-sm"
                          onClick={() => void toggleArchived(rule)}
                        >
                          {rule.archived ? '启用' : '停用'}
                        </button>
                        {!isDefaultId ? (
                          <button
                            type="button"
                            className="cp-btn cp-set-btn-danger cp-btn-sm"
                            onClick={() => {
                              setConfirmError(null);
                              setConfirm({ kind: 'delete', rule });
                            }}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            删除
                          </button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })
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
          tone={confirm.kind === 'delete' ? 'danger' : 'default'}
          size="sm"
          title={confirm.kind === 'delete' ? `删除自定义规则「${confirm.rule.name}」？` : '恢复默认规则库？'}
          footer={
            <>
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={confirmBusy}
                onClick={() => setConfirm(null)}
              >
                取消
              </button>
              <button
                type="button"
                className={`cp-btn ${confirm.kind === 'delete' ? 'cp-set-btn-danger-solid' : 'cp-btn-primary'}`}
                disabled={confirmBusy}
                onClick={() => void handleConfirm()}
              >
                {confirmBusy ? '正在处理…' : confirm.kind === 'delete' ? '确认删除' : '确认恢复默认'}
              </button>
            </>
          }
        >
          {confirmError !== null ? (
            <div className="cp-set-inline-error" role="alert">
              {confirmError}
            </div>
          ) : null}
          {confirm.kind === 'delete' ? (
            <div className="cp-set-stack-sm">
              <p>
                将删除规则「{confirm.rule.name}」。如果该规则已被历史批次或模板引用，core 只会将其
                <strong>停用并保留记录</strong>
                （历史仍可读），不会物理删除。
              </p>
              <p className="cp-set-hint">删除后无法在规则库中重新启用；如需保留，请改用「停用」。</p>
            </div>
          ) : (
            <div className="cp-set-stack-sm">
              <p>将把 15 条默认规则恢复为初始状态（名称、分类、分值、排序、启用状态），并重置当前学期全部默认规则的自定义修改。</p>
              <ul className="cp-set-list">
                <li>未被任何批次 / 模板引用的自定义规则：将被移除。</li>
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
