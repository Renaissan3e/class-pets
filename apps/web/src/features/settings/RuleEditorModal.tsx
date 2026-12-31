/**
 * 新建 / 编辑规则弹窗（docs/ui-redesign-plan.md E.9）：共享 Dialog + 共享表单原语（.cp-form-grid / .cp-input / .cp-select / .cp-check）。
 * 字段：名称、分类（三大预设 + 自定义）、生效范围、手动可用、方向、分值（1–100）、别名、排序值。
 * 保存调用 core 命令 rule.add / rule.update，错误同时 inline + toast 显示。
 * 编辑既有规则时不提交 autoImport 补丁，完整保留 core 中已有值（旧数据兼容）。
 */
import { useState, type FormEvent } from 'react';
import { AlertCircle, Pencil, Plus } from 'lucide-react';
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
import { DEFAULT_CATEGORY_ORDER } from './ruleMeta';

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
  const [aliasesInput, setAliasesInput] = useState((rule?.aliases ?? []).join('，'));
  const [sortOrderInput, setSortOrderInput] = useState(String(rule?.sortOrder ?? nextSortOrder));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 旧数据兼容：若既有规则在 core 中带 autoImport=true，则必须继续保留 manual 分值对象，
  // 否则 rule.update 校验会失败；界面不再暴露 autoImport 控件，保存补丁也不带该字段。
  const hasLegacyAutoImport = rule?.autoImport === true;
  const showScoreFields = manualEnabled || hasLegacyAutoImport;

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

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="md"
      icon={rule !== null ? <Pencil size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}
      title={rule !== null ? `编辑规则「${rule.name}」` : '新建规则'}
      subtitle={
        isEdit
          ? '修改只影响之后的加减分；历史批次保留当时的分值快照。'
          : '自定义规则用于手动加减分，可在加减分操作台作为按钮出现。'
      }
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="submit" form={FORM_ID} className="cp-btn cp-btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? <span className="cp-spinner" aria-hidden="true" /> : null}
            {busy ? '正在保存…' : isEdit ? '保存修改' : '创建规则'}
          </button>
        </>
      }
    >
      <form id={FORM_ID} className="cp-set-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {error !== null ? (
          <div className="cp-form-error" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="cp-form-grid">
          <div className="cp-field is-full">
            <label className="cp-field-label" htmlFor="cp-rule-name">
              规则名称 <span className="cp-required" aria-hidden="true">*</span>
            </label>
            <input
              id="cp-rule-name"
              className="cp-input"
              type="text"
              value={name}
              maxLength={40}
              placeholder="例：课堂积极发言"
              autoComplete="off"
              spellCheck={false}
              data-autofocus
              onChange={(event) => setName(event.target.value)}
            />
            {rule !== null ? (
              <span className="cp-field-hint">
                固定 id：<code className="cp-set-code">{rule.id}</code>
              </span>
            ) : null}
          </div>

          <div className="cp-field">
            <label className="cp-field-label" htmlFor="cp-rule-category">
              分类 <span className="cp-required" aria-hidden="true">*</span>
            </label>
            <select
              id="cp-rule-category"
              className="cp-select"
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
                className="cp-input cp-set-input-sub"
                type="text"
                value={customCategory}
                maxLength={20}
                placeholder="输入自定义分类名称"
                autoComplete="off"
                aria-label="自定义分类名称"
                onChange={(event) => setCustomCategory(event.target.value)}
              />
            ) : null}
          </div>

          <div className="cp-field">
            <label className="cp-field-label" htmlFor="cp-rule-scope">
              生效范围 <span className="cp-required" aria-hidden="true">*</span>
            </label>
            <select
              id="cp-rule-scope"
              className="cp-select"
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
            <span className="cp-field-hint">指定班级后，该规则只在对应班级的加减分面板出现。</span>
          </div>

          <fieldset className="cp-set-fieldset is-full">
            <legend>计分配置</legend>

            <label className="cp-check">
              <input
                type="checkbox"
                checked={manualEnabled}
                onChange={(event) => setManualEnabled(event.target.checked)}
              />
              <span className="cp-check-text">
                <strong>允许手动加减分</strong>
                <span className="cp-field-hint">在「加减分操作台」中作为按钮出现。</span>
              </span>
            </label>

            {showScoreFields ? (
              <div className="cp-form-grid cp-set-fieldset-grid">
                <div className="cp-field">
                  <label className="cp-field-label" htmlFor="cp-rule-direction">
                    方向 <span className="cp-required" aria-hidden="true">*</span>
                  </label>
                  <select
                    id="cp-rule-direction"
                    className="cp-select"
                    value={direction}
                    onChange={(event) => setDirection(event.target.value === 'deduct' ? 'deduct' : 'add')}
                  >
                    <option value="add">加分（+）</option>
                    <option value="deduct">扣分（−）</option>
                  </select>
                  {!manualEnabled && hasLegacyAutoImport ? (
                    <span className="cp-field-hint">该规则当前不提供手动分值；勾选「允许手动加减分」后会按此方向与分值在加减分面板出现。</span>
                  ) : null}
                </div>
                <div className="cp-field">
                  <label className="cp-field-label" htmlFor="cp-rule-points">
                    分值（{RULE_POINTS_MIN}–{RULE_POINTS_MAX} 正整数）{' '}
                    <span className="cp-required" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="cp-rule-points"
                    className="cp-input cp-set-points-input"
                    type="text"
                    inputMode="numeric"
                    value={pointsInput}
                    autoComplete="off"
                    onChange={(event) => setPointsInput(event.target.value)}
                  />
                  <span className="cp-field-hint">
                    实际分值：{direction === 'add' ? '+' : '−'}
                    {/^\d+$/.test(pointsInput.trim()) ? pointsInput.trim() : '?'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="cp-field-hint">
                该规则当前不提供手动加减分；勾选上方选项后可设置方向与分值，并在加减分操作台使用。
              </div>
            )}
          </fieldset>

          <div className="cp-field">
            <label className="cp-field-label" htmlFor="cp-rule-aliases">
              别名 <span className="cp-field-optional">可选</span>
            </label>
            <input
              id="cp-rule-aliases"
              className="cp-input"
              type="text"
              value={aliasesInput}
              placeholder="用逗号分隔，例：积极举手，发言"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setAliasesInput(event.target.value)}
            />
            <span className="cp-field-hint">逗号 / 顿号 / 分号分隔；用于识别同一规则的其他叫法。</span>
          </div>

          <div className="cp-field">
            <label className="cp-field-label" htmlFor="cp-rule-sort">
              排序值（越小越靠前）
            </label>
            <input
              id="cp-rule-sort"
              className="cp-input cp-set-points-input"
              type="text"
              inputMode="numeric"
              value={sortOrderInput}
              autoComplete="off"
              onChange={(event) => setSortOrderInput(event.target.value)}
            />
            <span className="cp-field-hint">也可在列表中用上移 / 下移调整同分类内顺序。</span>
          </div>
        </div>
      </form>
    </Modal>
  );
}
