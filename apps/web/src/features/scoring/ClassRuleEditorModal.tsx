/**
 * 班级规则编辑弹窗：编辑本班规则库中的一条规则副本（名称 / 分类 / 手动方向与分值 / 别名）。
 * 保存调用 core 命令 classRule.update，仅影响当前班级；不修改通用规则库或其他班级。
 */
import { useState, type FormEvent } from 'react';
import { AlertCircle, Pencil } from 'lucide-react';
import {
  RULE_POINTS_MAX,
  RULE_POINTS_MIN,
  type ClassRuleData,
  type Rule,
  type RuleManual,
} from '@class-pets/core';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/ToastProvider';
import { useAppStore } from '../../store/appStore';
import { DEFAULT_CATEGORY_ORDER } from '../settings/ruleMeta';

export interface ClassRuleEditorModalProps {
  rule: Rule;
  className: string;
  onClose: () => void;
}

const CUSTOM_CATEGORY = '__custom__';
const FORM_ID = 'cp-class-rule-editor-form';

function parseAliases(text: string): string[] {
  const result: string[] = [];
  for (const part of text.split(/[,，、;；\n]/)) {
    const item = part.trim().replace(/\s+/g, ' ');
    if (item !== '' && !result.includes(item)) result.push(item);
  }
  return result;
}

export function ClassRuleEditorModal({ rule, className, onClose }: ClassRuleEditorModalProps) {
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();
  const presetCategory = DEFAULT_CATEGORY_ORDER.includes(rule.category) ? rule.category : null;

  const [name, setName] = useState(rule.name);
  const [categoryChoice, setCategoryChoice] = useState<string>(
    presetCategory !== null ? presetCategory : CUSTOM_CATEGORY,
  );
  const [customCategory, setCustomCategory] = useState(presetCategory === null ? rule.category : '');
  const [manualEnabled, setManualEnabled] = useState(rule.manual?.enabled ?? false);
  const [direction, setDirection] = useState<'add' | 'deduct'>(rule.manual?.direction ?? 'add');
  const [pointsInput, setPointsInput] = useState(String(rule.manual?.points ?? 1));
  const [aliasesInput, setAliasesInput] = useState(rule.aliases.join('，'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hasLegacyAutoImport = rule.autoImport === true;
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

    let manual: RuleManual | null = null;
    if (showScoreFields) {
      if (!/^\d+$/.test(pointsInput.trim())) {
        setError(`分值须为 ${RULE_POINTS_MIN}–${RULE_POINTS_MAX} 的正整数`);
        return;
      }
      const points = Number(pointsInput.trim());
      if (points < RULE_POINTS_MIN || points > RULE_POINTS_MAX) {
        setError(`分值须在 ${RULE_POINTS_MIN}–${RULE_POINTS_MAX} 之间`);
        return;
      }
      manual = { enabled: manualEnabled, direction, points };
    }

    setBusy(true);
    try {
      const result = await dispatch<ClassRuleData>({
        type: 'classRule.update',
        ruleId: rule.id,
        patch: {
          name: trimmedName,
          category,
          manual,
          aliases: parseAliases(aliasesInput),
        },
      });
      if (!result.ok) {
        setError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({ message: `已保存本班规则「${trimmedName}」`, tone: 'success' });
      onClose();
    } catch (caught) {
      const message = `保存本班规则失败：${caught instanceof Error ? caught.message : String(caught)}`;
      setError(message);
      showToast({ message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      busy={busy}
      size="md"
      icon={<Pencil size={18} aria-hidden="true" />}
      title={`编辑本班规则「${rule.name}」`}
      description={`${className} · 仅修改本班规则库，不影响通用规则库与其他班级。`}
      footer={
        <>
          <button type="button" className="cp-btn cp-btn-secondary" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="submit" form={FORM_ID} className="cp-btn cp-btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? <span className="cp-spinner" aria-hidden="true" /> : null}
            {busy ? '正在保存…' : '保存修改'}
          </button>
        </>
      }
    >
      <form id={FORM_ID} className="cp-cls-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        {error !== null ? (
          <div className="cp-form-error" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="cp-form-grid">
          <div className="cp-field is-full">
            <label className="cp-field-label" htmlFor="cp-class-rule-name">
              规则名称 <span className="cp-required" aria-hidden="true">*</span>
            </label>
            <input
              id="cp-class-rule-name"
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
          </div>

          <div className="cp-field is-full">
            <label className="cp-field-label" htmlFor="cp-class-rule-category">
              分类 <span className="cp-required" aria-hidden="true">*</span>
            </label>
            <select
              id="cp-class-rule-category"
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
                className="cp-input cp-cls-input-sub"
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

          <fieldset className="cp-cls-fieldset is-full">
            <legend>计分配置</legend>
            <label className="cp-check">
              <input
                type="checkbox"
                checked={manualEnabled}
                onChange={(event) => setManualEnabled(event.target.checked)}
              />
              <span className="cp-check-text">
                <strong>允许手动加减分</strong>
              </span>
            </label>
            {showScoreFields ? (
              <div className="cp-form-grid cp-cls-fieldset-grid">
                <div className="cp-field">
                  <label className="cp-field-label" htmlFor="cp-class-rule-direction">
                    方向 <span className="cp-required" aria-hidden="true">*</span>
                  </label>
                  <select
                    id="cp-class-rule-direction"
                    className="cp-select"
                    value={direction}
                    onChange={(event) => setDirection(event.target.value === 'deduct' ? 'deduct' : 'add')}
                  >
                    <option value="add">加分（+）</option>
                    <option value="deduct">扣分（−）</option>
                  </select>
                </div>
                <div className="cp-field">
                  <label className="cp-field-label" htmlFor="cp-class-rule-points">
                    分值（{RULE_POINTS_MIN}–{RULE_POINTS_MAX} 正整数）{' '}
                    <span className="cp-required" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="cp-class-rule-points"
                    className="cp-input cp-cls-points-input"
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
              <div className="cp-field-hint">当前不提供手动加减分；勾选上方选项后可设置。</div>
            )}
          </fieldset>

          <div className="cp-field is-full">
            <label className="cp-field-label" htmlFor="cp-class-rule-aliases">
              别名 <span className="cp-field-optional">可选</span>
            </label>
            <input
              id="cp-class-rule-aliases"
              className="cp-input"
              type="text"
              value={aliasesInput}
              placeholder="用逗号分隔，例：积极举手，发言"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setAliasesInput(event.target.value)}
            />
            <span className="cp-field-hint">逗号 / 顿号 / 分号分隔。</span>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
