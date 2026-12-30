/**
 * 新建 / 编辑规则弹窗。
 * 字段：名称、分类（三大预设 + 自定义）、生效范围、手动可用、方向、分值（1–100）、
 * 是否允许自动导入（仅 9 条固定自动规则可切换）、别名、排序值。
 * 保存调用 core 命令 rule.add / rule.update，错误同时 inline + toast 显示。
 */
import { useState, type FormEvent } from 'react';
import {
  RULE_POINTS_MAX,
  RULE_POINTS_MIN,
  type Rule,
  type RuleData,
  type RuleManual,
  type RuleUpdatePatch,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { Modal } from './Modal';
import { AUTO_TRIGGER_BY_RULE_ID, DEFAULT_CATEGORY_ORDER } from './ruleMeta';

export interface RuleClassOption {
  id: string;
  name: string;
  archived: boolean;
}

export interface RuleEditorModalProps {
  /** null = 新建规则 */
  rule: Rule | null;
  classes: RuleClassOption[];
  nextSortOrder: number;
  onClose: () => void;
}

const CUSTOM_CATEGORY = '__custom__';
const FORM_ID = 'cp-rule-editor-form';

function parseAliases(text: string): string[] {
  const result: string[] = [];
  for (const part of text.split(/[,，、;；\n]/)) {
    const item = part.trim().replace(/\s+/g, ' ');
    if (item !== '' && !result.includes(item)) result.push(item);
  }
  return result;
}

export function RuleEditorModal({ rule, classes, nextSortOrder, onClose }: RuleEditorModalProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const isEdit = rule !== null;
  const isAutoRule = rule !== null && AUTO_TRIGGER_BY_RULE_ID[rule.id] !== undefined;
  const presetCategory =
    rule !== null && DEFAULT_CATEGORY_ORDER.includes(rule.category) ? rule.category : null;

  const [name, setName] = useState(rule?.name ?? '');
  const [categoryChoice, setCategoryChoice] = useState<string>(
    rule === null ? DEFAULT_CATEGORY_ORDER[0]! : presetCategory !== null ? presetCategory : CUSTOM_CATEGORY,
  );
  const [customCategory, setCustomCategory] = useState(
    rule !== null && presetCategory === null ? rule.category : '',
  );
  const [scope, setScope] = useState<string>(rule?.scope ?? 'all');
  const [manualEnabled, setManualEnabled] = useState(rule?.manual?.enabled ?? true);
  const [direction, setDirection] = useState<'add' | 'deduct'>(rule?.manual?.direction ?? 'add');
  const [pointsInput, setPointsInput] = useState(String(rule?.manual?.points ?? 1));
  const [autoImport, setAutoImport] = useState(isAutoRule ? (rule?.autoImport ?? true) : false);
  const [aliasesInput, setAliasesInput] = useState((rule?.aliases ?? []).join('，'));
  const [sortOrderInput, setSortOrderInput] = useState(String(rule?.sortOrder ?? nextSortOrder));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const effectiveAutoImport = isAutoRule ? autoImport : false;
  const showScoreFields = manualEnabled || effectiveAutoImport;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const trimmedName = name.trim().replace(/\s+/g, ' ');
    if (trimmedName === '') {
      setError('请填写规则名称');
      return;
    }
    const category = categoryChoice === CUSTOM_CATEGORY ? customCategory.trim() : categoryChoice;
    if (category === '') {
      setError('请填写自定义分类名称');
      return;
    }
    if (!/^\d+$/.test(pointsInput.trim())) {
      setError(`分值须为 ${RULE_POINTS_MIN}–${RULE_POINTS_MAX} 的正整数`);
      return;
    }
    const points = Number(pointsInput.trim());
    if (points < RULE_POINTS_MIN || points > RULE_POINTS_MAX) {
      setError(`分值须在 ${RULE_POINTS_MIN}–${RULE_POINTS_MAX} 之间`);
      return;
    }
    if (!/^-?\d+$/.test(sortOrderInput.trim())) {
      setError('排序值须为整数（越小越靠前）');
      return;
    }
    const sortOrder = Number(sortOrderInput.trim());
    const aliases = parseAliases(aliasesInput);
    const manual: RuleManual | null = showScoreFields ? { enabled: manualEnabled, direction, points } : null;

    setBusy(true);
    try {
      if (rule !== null) {
        const patch: RuleUpdatePatch = {
          name: trimmedName,
          category,
          scope,
          manual,
          autoImport: effectiveAutoImport,
          aliases,
          sortOrder,
        };
        const result = await dispatch<RuleData>({ type: 'rule.update', ruleId: rule.id, patch });
        if (!result.ok) {
          setError(result.message);
          showToast({ message: result.message, tone: 'error' });
          return;
        }
        showToast({ message: `已保存规则「${trimmedName}」`, tone: 'success' });
      } else {
        const result = await dispatch<RuleData>({
          type: 'rule.add',
          rule: {
            name: trimmedName,
            category,
            scope,
            manual,
            autoImport: false,
            aliases,
            sortOrder,
          },
        });
        if (!result.ok) {
          setError(result.message);
          showToast({ message: result.message, tone: 'error' });
          return;
        }
        showToast({ message: `已新建规则「${trimmedName}」`, tone: 'success' });
      }
      onClose();
    } catch (caught) {
      const message = `保存规则失败：${caught instanceof Error ? caught.message : String(caught)}`;
      setError(message);
      showToast({ message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const hasUnknownScope = rule !== null && rule.scope !== 'all' && !classes.some((item) => item.id === rule.scope);
  const triggerText = rule !== null ? AUTO_TRIGGER_BY_RULE_ID[rule.id] : undefined;

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={rule !== null ? `编辑规则「${rule.name}」` : '新建规则'}
      subtitle={
        isEdit
          ? '修改只影响之后的加减分与导入；历史批次保留当时的分值快照。'
          : '自定义规则用于手动加减分；自动导入只匹配 9 条固定 id 的默认规则。'
      }
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="submit" form={FORM_ID} className="cp-btn cp-btn-primary" disabled={busy}>
            {busy ? '正在保存…' : isEdit ? '保存修改' : '创建规则'}
          </button>
        </>
      }
    >
      <form id={FORM_ID} className="cp-set-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {error !== null ? (
          <div className="cp-set-inline-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="cp-set-field">
          <label htmlFor="cp-rule-name">规则名称 *</label>
          <input
            id="cp-rule-name"
            className="cp-set-input"
            type="text"
            value={name}
            maxLength={40}
            placeholder="例：课堂积极发言"
            data-autofocus
            onChange={(event) => setName(event.target.value)}
          />
          {rule !== null ? (
            <span className="cp-set-hint">
              固定 id：<code>{rule.id}</code>
              {isAutoRule ? '（自动导入按此 id 匹配，改名不影响触发）' : ''}
            </span>
          ) : null}
        </div>

        <div className="cp-set-form-grid">
          <div className="cp-set-field">
            <label htmlFor="cp-rule-category">分类 *</label>
            <select
              id="cp-rule-category"
              className="cp-set-select"
              value={categoryChoice}
              onChange={(event) => setCategoryChoice(event.target.value)}
            >
              {DEFAULT_CATEGORY_ORDER.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value={CUSTOM_CATEGORY}>自定义分类…</option>
            </select>
            {categoryChoice === CUSTOM_CATEGORY ? (
              <input
                className="cp-set-input cp-set-input-sub"
                type="text"
                value={customCategory}
                maxLength={20}
                placeholder="输入自定义分类名称"
                aria-label="自定义分类名称"
                onChange={(event) => setCustomCategory(event.target.value)}
              />
            ) : null}
          </div>

          <div className="cp-set-field">
            <label htmlFor="cp-rule-scope">生效范围 *</label>
            <select
              id="cp-rule-scope"
              className="cp-set-select"
              value={scope}
              onChange={(event) => setScope(event.target.value)}
            >
              <option value="all">全部班级</option>
              {hasUnknownScope && rule !== null ? (
                <option value={rule.scope}>未知班级（{rule.scope}）</option>
              ) : null}
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.archived ? '（已归档）' : ''}
                </option>
              ))}
            </select>
            <span className="cp-set-hint">指定班级后，该规则只在对应班级的加减分面板出现。</span>
          </div>
        </div>

        <fieldset className="cp-set-fieldset">
          <legend>计分配置</legend>

          <label className="cp-set-check">
            <input
              type="checkbox"
              checked={manualEnabled}
              onChange={(event) => setManualEnabled(event.target.checked)}
            />
            <span>
              <strong>允许手动加减分</strong>
              <span className="cp-set-hint">在「加减分操作台」中作为按钮出现。</span>
            </span>
          </label>

          {isAutoRule ? (
            <label className="cp-set-check">
              <input
                type="checkbox"
                checked={autoImport}
                onChange={(event) => setAutoImport(event.target.checked)}
              />
              <span>
                <strong>允许自动导入触发</strong>
                <span className="cp-set-hint">关闭后，导入向导不会触发该规则（会提示并允许重新启用）。</span>
              </span>
            </label>
          ) : (
            <label className="cp-set-check is-disabled">
              <input type="checkbox" checked={false} disabled readOnly />
              <span>
                <strong>自动导入触发</strong>
                <span className="cp-set-hint">自动导入只匹配 9 条固定 id 的默认规则；自定义规则不会被导入触发。</span>
              </span>
            </label>
          )}

          {isAutoRule && triggerText !== undefined ? (
            <div className="cp-set-info cp-set-info-soft">
              <strong>自动触发口径（只读）：</strong>
              {triggerText}。分值可在下方修改，自动导入会使用修改后的分值。
            </div>
          ) : null}

          {showScoreFields ? (
            <div className="cp-set-form-grid">
              <div className="cp-set-field">
                <label htmlFor="cp-rule-direction">方向 *</label>
                <select
                  id="cp-rule-direction"
                  className="cp-set-select"
                  value={direction}
                  onChange={(event) => setDirection(event.target.value === 'deduct' ? 'deduct' : 'add')}
                >
                  <option value="add">加分（+）</option>
                  <option value="deduct">扣分（−）</option>
                </select>
                {!manualEnabled && effectiveAutoImport ? (
                  <span className="cp-set-hint">不提供手动分值；此处方向/分值仅用于自动导入。</span>
                ) : null}
              </div>
              <div className="cp-set-field">
                <label htmlFor="cp-rule-points">分值（{RULE_POINTS_MIN}–{RULE_POINTS_MAX} 正整数）*</label>
                <input
                  id="cp-rule-points"
                  className="cp-set-input"
                  type="text"
                  inputMode="numeric"
                  value={pointsInput}
                  onChange={(event) => setPointsInput(event.target.value)}
                />
                <span className="cp-set-hint">
                  实际分值：{direction === 'add' ? '+' : '−'}
                  {/^\d+$/.test(pointsInput.trim()) ? pointsInput.trim() : '?'}
                </span>
              </div>
            </div>
          ) : (
            <div className="cp-set-hint">
              该规则既不允许手动加减分，也不参与自动导入；保存后不会在任何计分入口生效。
            </div>
          )}
        </fieldset>

        <div className="cp-set-form-grid">
          <div className="cp-set-field">
            <label htmlFor="cp-rule-aliases">别名（可选）</label>
            <input
              id="cp-rule-aliases"
              className="cp-set-input"
              type="text"
              value={aliasesInput}
              placeholder="用逗号分隔，例：积极举手，发言"
              onChange={(event) => setAliasesInput(event.target.value)}
            />
            <span className="cp-set-hint">逗号 / 顿号 / 分号分隔；用于识别同一规则的其他叫法。</span>
          </div>
          <div className="cp-set-field">
            <label htmlFor="cp-rule-sort">排序值（越小越靠前）</label>
            <input
              id="cp-rule-sort"
              className="cp-set-input"
              type="text"
              inputMode="numeric"
              value={sortOrderInput}
              onChange={(event) => setSortOrderInput(event.target.value)}
            />
            <span className="cp-set-hint">也可在列表中用上移 / 下移调整同分类内顺序。</span>
          </div>
        </div>
      </form>
    </Modal>
  );
}
