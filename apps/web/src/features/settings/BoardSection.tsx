/**
 * 设置 → 大屏与显示：
 *  - 大屏轮询间隔 pollSeconds（15–300 整数秒）；
 *  - 大屏 PIN（4–6 位数字）：设置 / 修改（校验当前 PIN）/ 忘记后直接重设（本地版无需云端令牌）/ 清除；
 *    算法约定（与 D2 大屏统一）：
 *      pinSalt = 16 字节随机数的 32 位小写 hex（crypto.getRandomValues）
 *      pinHash = await sha256Hex(pinSalt + ':' + pin)（64 位小写 hex）
 *    保存 settings.update { board: { pinSalt, pinHash } }；清除时两者同时为 null；
 *  - 显示名模式 displayNameMode（english / chinese / both）。
 */
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  KeyRound,
  Lock,
  MonitorPlay,
  Save,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  BOARD_POLL_DEFAULT,
  BOARD_POLL_MAX,
  BOARD_POLL_MIN,
  sha256Hex,
  type DisplayNameMode,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { displayName } from '../../lib/format';
import { useAppStore } from '../../store/appStore';

const PIN_PATTERN = /^\d{4,6}$/;

type PinMode = 'idle' | 'set' | 'change' | 'reset' | 'clear';

const DISPLAY_MODE_OPTIONS: { value: DisplayNameMode; label: string; desc: string }[] = [
  { value: 'english', label: '英文名', desc: '默认：只显示英文名（Ada）' },
  { value: 'chinese', label: '中文名', desc: '显示中文名，缺中文名时回退英文名（小艾）' },
  { value: 'both', label: '中文名（英文名）', desc: '同时显示中英文（小艾（Ada））' },
];

/** 16 字节随机盐 → 32 位小写 hex */
function randomSaltHex(): string {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('当前环境不支持 crypto.getRandomValues，无法生成 PIN 盐值');
  }
  const bytes = new Uint8Array(16);
  cryptoObj.getRandomValues(bytes);
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

export function BoardSection() {
  const snapshot = useAppStore((state) => state.snapshot);
  const dispatch = useAppStore((state) => state.dispatch);
  const { showToast } = useToast();

  const savedPoll = snapshot?.settings.board.pollSeconds ?? BOARD_POLL_DEFAULT;
  const [pollInput, setPollInput] = useState(String(savedPoll));
  const lastPollRef = useRef(String(savedPoll));
  const [pollBusy, setPollBusy] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);

  const [pinMode, setPinMode] = useState<PinMode>('idle');
  const [pinCurrent, setPinCurrent] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinAck, setPinAck] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  const savedDisplay = snapshot?.settings.displayNameMode ?? 'english';
  const [displayMode, setDisplayMode] = useState<DisplayNameMode>(savedDisplay);
  const lastDisplayRef = useRef(savedDisplay);
  const [displayBusy, setDisplayBusy] = useState(false);

  useEffect(() => {
    const key = String(savedPoll);
    if (lastPollRef.current !== key) {
      lastPollRef.current = key;
      setPollInput(key);
    }
  }, [savedPoll]);

  useEffect(() => {
    if (lastDisplayRef.current !== savedDisplay) {
      lastDisplayRef.current = savedDisplay;
      setDisplayMode(savedDisplay);
    }
  }, [savedDisplay]);

  if (!snapshot) return null;

  const board = snapshot.settings.board;
  const hasPin = board.pinHash !== null && board.pinSalt !== null;
  const activePinMode: PinMode = hasPin ? pinMode : pinMode === 'set' ? 'set' : 'idle';

  const pollTrimmed = pollInput.trim();
  const pollValid = /^\d+$/.test(pollTrimmed) && Number(pollTrimmed) >= BOARD_POLL_MIN && Number(pollTrimmed) <= BOARD_POLL_MAX;
  const pollErrorText = !pollValid
    ? pollTrimmed === ''
      ? `请填写 ${BOARD_POLL_MIN}–${BOARD_POLL_MAX} 的整数秒`
      : `须为 ${BOARD_POLL_MIN}–${BOARD_POLL_MAX} 的整数秒`
    : null;
  const pollDirty = pollValid ? Number(pollTrimmed) !== savedPoll : pollTrimmed !== String(savedPoll);

  const sampleStudent = snapshot.students.find((student) => student.active) ?? {
    englishName: 'Ada',
    chineseName: '小艾',
  };

  async function handleSavePoll(): Promise<void> {
    if (pollBusy) return;
    setPollError(null);
    if (!pollValid) {
      setPollError(`大屏轮询间隔须为 ${BOARD_POLL_MIN}–${BOARD_POLL_MAX} 的整数秒`);
      return;
    }
    setPollBusy(true);
    try {
      const result = await dispatch({ type: 'settings.update', patch: { board: { pollSeconds: Number(pollTrimmed) } } });
      if (!result.ok) {
        setPollError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({ message: `大屏轮询间隔已保存：每 ${Number(pollTrimmed)} 秒`, tone: 'success' });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setPollError(message);
      showToast({ message: `保存失败：${message}`, tone: 'error' });
    } finally {
      setPollBusy(false);
    }
  }

  function openPinMode(mode: PinMode): void {
    setPinMode(mode);
    setPinCurrent('');
    setPinNew('');
    setPinConfirm('');
    setPinAck(false);
    setPinError(null);
  }

  async function handleSavePin(): Promise<void> {
    if (pinBusy) return;
    setPinError(null);
    const mode = activePinMode;
    if (mode !== 'set' && mode !== 'change' && mode !== 'reset') return;

    if (!PIN_PATTERN.test(pinNew)) {
      setPinError('新 PIN 须为 4–6 位数字');
      return;
    }
    if (pinNew !== pinConfirm) {
      setPinError('两次输入的新 PIN 不一致');
      return;
    }
    if (mode === 'change' && !PIN_PATTERN.test(pinCurrent)) {
      setPinError('请输入当前 PIN（4–6 位数字）');
      return;
    }
    if (mode === 'reset' && !pinAck) {
      setPinError('请先勾选确认在本机直接重设大屏 PIN');
      return;
    }

    setPinBusy(true);
    try {
      const latestBoard = useAppStore.getState().snapshot?.settings.board;
      if (mode === 'change') {
        if (!latestBoard || latestBoard.pinSalt === null || latestBoard.pinHash === null) {
          setPinError('当前尚未设置 PIN，请改用「设置 PIN」');
          return;
        }
        const currentHash = await sha256Hex(`${latestBoard.pinSalt}:${pinCurrent}`);
        if (currentHash !== latestBoard.pinHash) {
          setPinError('当前 PIN 不正确；如果忘记了，可使用「忘记 PIN / 直接重设」');
          return;
        }
      }
      const pinSalt = randomSaltHex();
      const pinHash = await sha256Hex(`${pinSalt}:${pinNew}`);
      const result = await dispatch({ type: 'settings.update', patch: { board: { pinSalt, pinHash } } });
      if (!result.ok) {
        setPinError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({
        message: mode === 'change' ? '大屏 PIN 已修改' : mode === 'reset' ? '大屏 PIN 已重设' : '大屏 PIN 已设置',
        tone: 'success',
      });
      setPinMode('idle');
      setPinCurrent('');
      setPinNew('');
      setPinConfirm('');
      setPinAck(false);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setPinError(`设置 PIN 失败：${message}`);
      showToast({ message: `设置 PIN 失败：${message}`, tone: 'error' });
    } finally {
      setPinBusy(false);
    }
  }

  async function handleClearPin(): Promise<void> {
    if (pinBusy) return;
    setPinBusy(true);
    setPinError(null);
    try {
      const result = await dispatch({ type: 'settings.update', patch: { board: { pinSalt: null, pinHash: null } } });
      if (!result.ok) {
        setPinError(result.message);
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({ message: '已清除大屏 PIN（大屏退出只读将不再校验 PIN）', tone: 'success' });
      setPinMode('idle');
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setPinError(message);
      showToast({ message: `清除 PIN 失败：${message}`, tone: 'error' });
    } finally {
      setPinBusy(false);
    }
  }

  async function handleSaveDisplay(): Promise<void> {
    if (displayBusy) return;
    if (displayMode === savedDisplay) return;
    setDisplayBusy(true);
    try {
      const result = await dispatch({ type: 'settings.update', patch: { displayNameMode: displayMode } });
      if (!result.ok) {
        showToast({ message: result.message, tone: 'error' });
        return;
      }
      showToast({
        message: `显示名模式已保存：${DISPLAY_MODE_OPTIONS.find((item) => item.value === displayMode)?.label ?? displayMode}`,
        tone: 'success',
      });
    } catch (caught) {
      showToast({ message: `保存失败：${caught instanceof Error ? caught.message : String(caught)}`, tone: 'error' });
    } finally {
      setDisplayBusy(false);
    }
  }

  return (
    <div className="cp-set-stack">
      <section className="cp-card" aria-label="大屏轮询间隔">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <MonitorPlay size={18} aria-hidden="true" />
              大屏轮询间隔
            </h3>
            <p className="cp-set-hint">
              大屏可见时每隔该秒数检查一次更新（默认 {BOARD_POLL_DEFAULT} 秒，{BOARD_POLL_MIN}–{BOARD_POLL_MAX} 秒）；页面隐藏时暂停轮询。
            </p>
          </div>
          {pollDirty && pollValid ? <span className="cp-badge cp-badge-warning">有未保存修改</span> : null}
        </div>

        {pollError !== null ? (
          <div className="cp-set-inline-error" role="alert">
            {pollError}
          </div>
        ) : null}

        <div className="cp-set-field cp-set-field-narrow">
          <label htmlFor="cp-board-poll">轮询间隔（秒）</label>
          <div className="cp-set-input-with-suffix">
            <input
              id="cp-board-poll"
              className="cp-set-input cp-set-input-num"
              type="text"
              inputMode="numeric"
              value={pollInput}
              aria-invalid={pollErrorText !== null}
              onChange={(event) => {
                setPollInput(event.target.value);
                setPollError(null);
              }}
            />
            <span>秒</span>
          </div>
          {pollErrorText !== null ? (
            <span className="cp-set-field-error" role="alert">
              {pollErrorText}
            </span>
          ) : (
            <span className="cp-set-hint">当前生效：每 {savedPoll} 秒；大屏顶部可手动刷新，不受间隔限制。</span>
          )}
        </div>

        <div className="cp-set-actions-row">
          <button
            type="button"
            className="cp-btn cp-btn-primary"
            disabled={pollBusy || !pollValid || !pollDirty}
            onClick={() => void handleSavePoll()}
          >
            <Save size={16} aria-hidden="true" />
            {pollBusy ? '正在保存…' : '保存轮询间隔'}
          </button>
        </div>
      </section>

      <section className="cp-card" aria-label="大屏 PIN">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <Lock size={18} aria-hidden="true" />
              大屏 PIN（退出只读 / 教师入口）
            </h3>
            <p className="cp-set-hint">
              4–6 位数字；仅用于防止学生在大屏上误触退出只读。当前状态：
              {hasPin ? (
                <span className="cp-badge cp-badge-success">
                  <ShieldCheck size={13} aria-hidden="true" />
                  已设置
                </span>
              ) : (
                <span className="cp-badge cp-badge-neutral">未设置</span>
              )}
            </p>
          </div>
        </div>

        {hasPin ? (
          <div className="cp-set-pin-status">
            <div>
              <span className="cp-set-hint">pinSalt（32 位 hex）</span>
              <code className="cp-set-code cp-set-code-break">{board.pinSalt}</code>
            </div>
            <div>
              <span className="cp-set-hint">pinHash（SHA-256，64 位 hex）</span>
              <code className="cp-set-code cp-set-code-break">{board.pinHash}</code>
            </div>
          </div>
        ) : (
          <div className="cp-set-info">
            <KeyRound size={16} aria-hidden="true" />
            <span>尚未设置 PIN：大屏当前无需 PIN 即可退出只读。建议设置一个 4–6 位数字 PIN。</span>
          </div>
        )}

        {pinError !== null ? (
          <div className="cp-set-inline-error" role="alert">
            {pinError}
          </div>
        ) : null}

        {activePinMode === 'idle' ? (
          <div className="cp-set-actions-row">
            {hasPin ? (
              <>
                <button type="button" className="cp-btn cp-btn-primary" onClick={() => openPinMode('change')}>
                  <KeyRound size={16} aria-hidden="true" />
                  修改 PIN
                </button>
                <button type="button" className="cp-btn cp-btn-secondary" onClick={() => openPinMode('reset')}>
                  忘记 PIN / 直接重设
                </button>
                <button
                  type="button"
                  className="cp-btn cp-set-btn-danger"
                  onClick={() => openPinMode('clear')}
                >
                  清除 PIN
                </button>
              </>
            ) : (
              <button type="button" className="cp-btn cp-btn-primary" onClick={() => openPinMode('set')}>
                <KeyRound size={16} aria-hidden="true" />
                设置 PIN
              </button>
            )}
          </div>
        ) : null}

        {activePinMode === 'set' || activePinMode === 'change' || activePinMode === 'reset' ? (
          <div className="cp-set-pin-form">
            {activePinMode === 'reset' ? (
              <div className="cp-set-inline-warning" role="note">
                <strong>忘记 PIN？</strong>
                本地版尚未接入云同步，没有云端令牌可验证：确认您是本机教师后可直接重设大屏 PIN（不需要云端令牌）。后续接入云同步后，将改为验证同步令牌后重设。
              </div>
            ) : null}

            {activePinMode === 'change' ? (
              <div className="cp-set-field cp-set-field-narrow">
                <label htmlFor="cp-pin-current">当前 PIN</label>
                <input
                  id="cp-pin-current"
                  className="cp-set-input cp-set-input-num"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={pinCurrent}
                  placeholder="输入当前 4–6 位数字 PIN"
                  data-autofocus
                  onChange={(event) => {
                    setPinCurrent(event.target.value.replace(/\D/g, '').slice(0, 6));
                    setPinError(null);
                  }}
                />
              </div>
            ) : null}

            <div className="cp-set-form-grid">
              <div className="cp-set-field">
                <label htmlFor="cp-pin-new">{activePinMode === 'change' ? '新 PIN' : 'PIN'}（4–6 位数字）</label>
                <input
                  id="cp-pin-new"
                  className="cp-set-input cp-set-input-num"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  value={pinNew}
                  placeholder="4–6 位数字"
                  data-autofocus={activePinMode !== 'change' ? true : undefined}
                  onChange={(event) => {
                    setPinNew(event.target.value.replace(/\D/g, '').slice(0, 6));
                    setPinError(null);
                  }}
                />
              </div>
              <div className="cp-set-field">
                <label htmlFor="cp-pin-confirm">确认新 PIN</label>
                <input
                  id="cp-pin-confirm"
                  className="cp-set-input cp-set-input-num"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  value={pinConfirm}
                  placeholder="再次输入"
                  onChange={(event) => {
                    setPinConfirm(event.target.value.replace(/\D/g, '').slice(0, 6));
                    setPinError(null);
                  }}
                />
              </div>
            </div>

            {activePinMode === 'reset' ? (
              <label className="cp-set-check">
                <input
                  type="checkbox"
                  checked={pinAck}
                  onChange={(event) => {
                    setPinAck(event.target.checked);
                    setPinError(null);
                  }}
                />
                <span>
                  <strong>我确认在本机直接重设大屏 PIN</strong>
                  <span className="cp-set-hint">重设后旧 PIN 立即失效，新 PIN 哈希会随快照保存。</span>
                </span>
              </label>
            ) : null}

            <div className="cp-set-actions-row">
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={pinBusy}
                onClick={() => openPinMode('idle')}
              >
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-btn-primary"
                disabled={pinBusy || (activePinMode === 'reset' && !pinAck)}
                onClick={() => void handleSavePin()}
              >
                <Check size={16} aria-hidden="true" />
                {pinBusy ? '正在保存…' : activePinMode === 'change' ? '确认修改 PIN' : activePinMode === 'reset' ? '确认重设 PIN' : '保存 PIN'}
              </button>
              {activePinMode === 'change' ? (
                <button
                  type="button"
                  className="cp-btn cp-btn-ghost"
                  disabled={pinBusy}
                  onClick={() => openPinMode('reset')}
                >
                  忘记当前 PIN？直接重设
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {activePinMode === 'clear' ? (
          <div className="cp-set-inline-warning" role="alert">
            <p>
              <strong>确认清除大屏 PIN？</strong>
              清除后大屏退出只读将不再需要 PIN（任何拿到设备的人都能退出只读）；可随时重新设置。
            </p>
            <div className="cp-set-actions-row">
              <button
                type="button"
                className="cp-btn cp-btn-secondary"
                disabled={pinBusy}
                onClick={() => openPinMode('idle')}
              >
                取消
              </button>
              <button
                type="button"
                className="cp-btn cp-set-btn-danger-solid"
                disabled={pinBusy}
                onClick={() => void handleClearPin()}
              >
                {pinBusy ? '正在清除…' : '确认清除 PIN'}
              </button>
            </div>
          </div>
        ) : null}

        <details className="cp-set-details">
          <summary>PIN 哈希约定（供大屏校验与排查）</summary>
          <ul className="cp-set-list cp-set-list-tight">
            <li>
              <code>pinSalt</code>：16 字节随机数 → 32 位小写 hex（<code>crypto.getRandomValues(new Uint8Array(16))</code>）。
            </li>
            <li>
              <code>pinHash</code>：<code>await sha256Hex(pinSalt + ':' + pin)</code>（core 的 SHA-256，64 位小写 hex）。
            </li>
            <li>校验：用快照中保存的 pinSalt 与输入的 4–6 位数字 PIN 重新计算并比较 pinHash；不保存明文 PIN。</li>
            <li>清除时 <code>pinSalt</code> 与 <code>pinHash</code> 同时设为 <code>null</code>；修改 / 重设时生成新的随机盐。</li>
          </ul>
        </details>
      </section>

      <section className="cp-card" aria-label="显示名模式">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <UserRound size={18} aria-hidden="true" />
              显示名模式
            </h3>
            <p className="cp-set-hint">影响总览、加减分、大屏、历史等页面的学生显示名；缺中文名时始终回退英文名。当前生效：{DISPLAY_MODE_OPTIONS.find((item) => item.value === savedDisplay)?.label ?? savedDisplay}。</p>
          </div>
          {displayMode !== savedDisplay ? <span className="cp-badge cp-badge-warning">有未保存修改</span> : null}
        </div>

        <div className="cp-set-radio-grid" role="radiogroup" aria-label="显示名模式">
          {DISPLAY_MODE_OPTIONS.map((option) => {
            const checked = displayMode === option.value;
            return (
              <label key={option.value} className={`cp-set-radio-card${checked ? ' is-checked' : ''}`}>
                <input
                  type="radio"
                  name="cp-display-mode"
                  value={option.value}
                  checked={checked}
                  onChange={() => setDisplayMode(option.value)}
                />
                <span className="cp-set-radio-body">
                  <strong>{option.label}</strong>
                  <span className="cp-set-hint">{option.desc}</span>
                  <span className="cp-set-radio-preview">示例：{displayName(sampleStudent, option.value)}</span>
                </span>
              </label>
            );
          })}
        </div>

        <div className="cp-set-actions-row">
          <button
            type="button"
            className="cp-btn cp-btn-primary"
            disabled={displayBusy || displayMode === savedDisplay}
            onClick={() => void handleSaveDisplay()}
          >
            <Eye size={16} aria-hidden="true" />
            {displayBusy ? '正在保存…' : '保存显示名模式'}
          </button>
        </div>
      </section>
    </div>
  );
}
