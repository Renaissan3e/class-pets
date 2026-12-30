/**
 * 课堂大屏（/board）：全屏只读宠物卡片墙。
 *
 *  - 用 position: fixed; inset: 0 覆盖 AppLayout 的侧栏/顶栏，不依赖修改布局；
 *  - 宠物素材读取本地 `${BASE_URL}pets/pets.json`（每只 8 阶段，Lv.N → 第 N 张图），
 *    图片失败/缺失时降级为 emoji + 主题色圆形占位；
 *  - 轮询间隔取 settings.board.pollSeconds（15–300s，默认 45s），页面隐藏暂停、可见立即刷新；
 *  - 工具栏鼠标移动显示、静止 3 秒淡出；键盘聚焦时保持可见；
 *  - 退出只读（锁按钮 / Esc）需通过大屏 PIN 校验：
 *      pinHash = sha256Hex(`${pinSalt}:${pin}`)（见 ./pin.ts，与设置页 D3 共用约定）；
 *    未设置 PIN 时弹出二次确认；
 *  - 本页没有任何编辑入口。
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  Crown,
  LockKeyhole,
  Maximize2,
  Minimize2,
  PawPrint,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BOARD_POLL_DEFAULT,
  BOARD_POLL_MAX,
  BOARD_POLL_MIN,
  DEFAULT_LEVEL_THRESHOLDS,
  levelProgress,
  type DisplayNameMode,
  type PetDefinition,
  type Student,
  type SyncState,
} from '@class-pets/core';
import { useToast } from '../../components/ToastProvider';
import { displayName, formatClock, signedText } from '../../lib/format';
import { useAppStore } from '../../store/appStore';
import { activeClasses, activeStudents, resolveCurrentClassId } from '../../store/selectors';
import { PIN_MAX_LENGTH, verifyPin } from './pin';
import { buildPetMap, getCachedPetPack, loadPetPack, petImageUrl } from './pets';
import './board.css';

const TOOLBAR_IDLE_MS = 3000;
const BUBBLE_DURATION_MS = 5000;
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;
const DEFAULT_PET_COLOR = '#EDE7FF';

type ExitModal = null | 'pin' | 'confirm';

interface BubbleInfo {
  key: number;
  delta: number;
}

/* ------------------------------------------------------------------ */
/* 时钟（独立组件：每秒只重渲染自身）                                    */
/* ------------------------------------------------------------------ */

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function Clock() {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const timeText = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const dateText = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${WEEKDAYS[now.getDay()]}`;

  return (
    <div className="cpb-clock" aria-label={`当前时间 ${dateText} ${timeText}`}>
      <span className="cpb-clock-time cp-num" aria-hidden="true">
        {timeText}
      </span>
      <span className="cpb-clock-date" aria-hidden="true">
        {dateText}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 宠物素材包 hook                                                      */
/* ------------------------------------------------------------------ */

function usePetPack(): { pack: ReturnType<typeof getCachedPetPack>; failed: boolean; retry: () => void } {
  const [pack, setPack] = useState(() => getCachedPetPack());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const cached = getCachedPetPack();
    if (cached !== null) {
      setPack(cached);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setFailed(false);
    loadPetPack()
      .then((loaded) => {
        if (!cancelled) {
          setPack(loaded);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { pack, failed, retry };
}

/* ------------------------------------------------------------------ */
/* 学生宠物卡片                                                        */
/* ------------------------------------------------------------------ */

interface StudentCardProps {
  student: Student;
  thresholds: readonly number[];
  nameMode: DisplayNameMode;
  pet: PetDefinition | null;
  bubble: BubbleInfo | undefined;
  packLoading: boolean;
}

function StudentCard({ student, thresholds, nameMode, pet, bubble, packLoading }: StudentCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const progress = levelProgress(student.growth, thresholds);
  const petColor = pet?.color !== undefined && pet.color.trim() !== '' ? pet.color : DEFAULT_PET_COLOR;
  const stage =
    pet !== null
      ? pet.stages.find((item) => item.level === progress.level) ?? pet.stages[progress.petIndex]
      : undefined;
  const imgSrc = stage !== undefined && typeof stage.image === 'string' && stage.image !== '' ? petImageUrl(stage.image) : null;

  useEffect(() => {
    setImgFailed(false);
  }, [imgSrc]);

  const name = displayName(student, nameMode);
  const showImage = imgSrc !== null && !imgFailed;
  const emoji = pet?.emoji !== undefined && pet.emoji.trim() !== '' ? pet.emoji : '🐾';
  const altText = `${pet?.name ?? '宠物'} Lv.${progress.level}`;
  const showLoadingPlaceholder = pet === null && packLoading;
  const cardStyle = { '--cpb-pet-color': petColor } as CSSProperties;

  return (
    <article className={`cpb-card${progress.isMax ? ' is-max' : ''}`} style={cardStyle} data-student-id={student.id}>
      {bubble !== undefined ? (
        <span
          key={bubble.key}
          className={`cpb-bubble cp-num ${bubble.delta > 0 ? 'is-up' : 'is-down'}`}
          aria-hidden="true"
        >
          {signedText(bubble.delta)}
        </span>
      ) : null}

      <div className="cpb-card-stage">
        {showImage ? (
          <img
            className="cpb-pet-img"
            src={imgSrc}
            alt={altText}
            draggable={false}
            decoding="async"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div
            className={`cpb-pet-fallback${showLoadingPlaceholder ? ' is-loading' : ''}`}
            role="img"
            aria-label={altText}
          >
            <span aria-hidden="true">{emoji}</span>
          </div>
        )}
        <span className="cpb-level-badge">
          {progress.isMax ? <Crown aria-hidden="true" /> : null}
          Lv.{progress.level}
        </span>
      </div>

      <h3 className="cpb-name" title={name}>
        {name}
      </h3>

      <div
        className="cpb-progress"
        role="progressbar"
        aria-label={`${name} 本级进度`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-valuetext={`Lv.${progress.level} 本级 ${progress.current}/${progress.required}`}
        title={`本级进度 ${progress.current}/${progress.required}（${progress.percent}%）`}
      >
        <div className="cpb-progress-fill" style={{ width: `${progress.percent}%` }} />
      </div>

      <p className="cpb-growth cp-num">
        {progress.isMax
          ? `已满级 · 成长值 ${student.growth}`
          : `成长值 ${student.growth} / 距下一级 ${progress.remaining}`}
      </p>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* 同步状态文案                                                        */
/* ------------------------------------------------------------------ */

function syncStatusText(state: SyncState): string {
  switch (state) {
    case 'unconfigured':
      return '本地模式 · 自动刷新';
    case 'idle':
      return '已连接 · 自动刷新';
    case 'syncing':
      return '同步中… · 自动刷新';
    case 'synced':
      return '已同步 · 自动刷新';
    case 'dirty':
      return '待同步 · 自动刷新';
    case 'offline':
      return '离线 · 自动刷新';
    case 'conflict':
      return '同步冲突 · 自动刷新';
    case 'error':
      return '同步异常 · 自动刷新';
    default:
      return '本地模式 · 自动刷新';
  }
}

/* ------------------------------------------------------------------ */
/* 页面                                                                */
/* ------------------------------------------------------------------ */

export default function BoardPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const snapshot = useAppStore((state) => state.snapshot);
  const devicePrefs = useAppStore((state) => state.devicePrefs);
  const syncStatus = useAppStore((state) => state.syncStatus);
  const persistence = useAppStore((state) => state.persistence);
  const updatePrefs = useAppStore((state) => state.updatePrefs);

  const packState = usePetPack();
  const pack = packState.pack;
  const petMap = useMemo(() => buildPetMap(pack), [pack]);

  /* ---------- 班级解析 ---------- */
  const classes = useMemo(() => (snapshot !== null ? activeClasses(snapshot) : []), [snapshot]);
  const boardClassId = useMemo(() => {
    if (snapshot === null) return null;
    const preferred = devicePrefs.boardClassId;
    if (preferred !== null && preferred !== undefined && classes.some((item) => item.id === preferred)) return preferred;
    return resolveCurrentClassId(snapshot, devicePrefs);
  }, [snapshot, devicePrefs, classes]);
  const currentClass = useMemo(
    () => classes.find((item) => item.id === boardClassId) ?? null,
    [classes, boardClassId],
  );
  const students = useMemo(
    () => (snapshot !== null && boardClassId !== null ? activeStudents(snapshot, boardClassId) : []),
    [snapshot, boardClassId],
  );

  const thresholds = snapshot?.settings.levelThresholds ?? DEFAULT_LEVEL_THRESHOLDS;
  const nameMode: DisplayNameMode = snapshot?.settings.displayNameMode ?? 'english';
  const termName = snapshot?.term.name ?? '当前学期';

  /* ---------- 轮询间隔 ---------- */
  const pollSeconds = useMemo(() => {
    const raw = snapshot?.settings.board.pollSeconds;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return BOARD_POLL_DEFAULT;
    return Math.min(BOARD_POLL_MAX, Math.max(BOARD_POLL_MIN, Math.round(raw)));
  }, [snapshot?.settings.board.pollSeconds]);

  /* ---------- 刷新（手动 + 轮询共用） ---------- */
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshAt, setLastRefreshAt] = useState<Date>(() => new Date());
  const refreshInFlightRef = useRef(false);

  const refresh = useCallback(
    async (manual: boolean) => {
      if (refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      if (manual) setRefreshing(true);
      try {
        const beforeError = useAppStore.getState().lastError;
        await useAppStore.getState().reloadFromDb();
        setLastRefreshAt(new Date());
        const after = useAppStore.getState();
        if (manual && after.lastError !== null && after.lastError !== beforeError) {
          showToast({ message: after.lastError, tone: 'error' });
        }
      } finally {
        refreshInFlightRef.current = false;
        if (manual) setRefreshing(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      stop();
      if (document.hidden) return;
      timer = window.setInterval(() => {
        void refresh(false);
      }, pollSeconds * 1000);
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        stop();
      } else {
        void refresh(false);
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [pollSeconds, refresh]);

  /* ---------- 全屏 ---------- */
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement !== null) {
        if (typeof document.exitFullscreen === 'function') await document.exitFullscreen();
        return;
      }
      const root = document.documentElement;
      if (typeof root.requestFullscreen !== 'function') {
        showToast({ message: '当前浏览器不支持自动全屏，请按 F11 进入全屏', tone: 'warning' });
        return;
      }
      await root.requestFullscreen();
    } catch {
      showToast({ message: '自动全屏失败，请按 F11 进入 / 退出全屏', tone: 'warning' });
    }
  }, [showToast]);

  /* ---------- 挂载：锁定页面滚动；卸载：退出全屏 ---------- */
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, []);

  useEffect(
    () => () => {
      if (document.fullscreenElement !== null && typeof document.exitFullscreen === 'function') {
        void document.exitFullscreen().catch(() => undefined);
      }
    },
    [],
  );

  /* ---------- 工具栏自动淡出 ---------- */
  const [toolbarShown, setToolbarShown] = useState(true);
  const [focusWithin, setFocusWithin] = useState(false);
  const interactiveRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);

  const [exitModal, setExitModal] = useState<ExitModal>(null);
  const modalOpenRef = useRef(false);

  useEffect(() => {
    modalOpenRef.current = exitModal !== null;
    interactiveRef.current = focusWithin || exitModal !== null;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setToolbarShown(true);
    if (interactiveRef.current) return;
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setToolbarShown(false);
    }, TOOLBAR_IDLE_MS);
  }, [focusWithin, exitModal]);

  useEffect(
    () => () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    },
    [],
  );

  const revealToolbar = useCallback(() => {
    if (interactiveRef.current) return;
    setToolbarShown(true);
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setToolbarShown(false);
    }, TOOLBAR_IDLE_MS);
  }, []);

  const onRootKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape' || modalOpenRef.current) return;
      revealToolbar();
    },
    [revealToolbar],
  );

  const onToolbarBlur = useCallback((event: ReactFocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (next === null || !event.currentTarget.contains(next)) setFocusWithin(false);
  }, []);

  /* ---------- 变化气泡 ---------- */
  const [bubbles, setBubbles] = useState<Record<string, BubbleInfo>>({});
  const prevGrowthRef = useRef<Map<string, number> | null>(null);
  const bubbleSeqRef = useRef(0);
  const bubbleTimersRef = useRef<Map<string, number>>(new Map());
  const allStudents = snapshot?.students;

  useEffect(() => {
    if (allStudents === undefined) return;
    const previous = prevGrowthRef.current;
    const nextMap = new Map<string, number>();
    for (const student of allStudents) nextMap.set(student.id, student.growth);

    if (previous === null) {
      // 初次加载不显示气泡，仅建立基线
      prevGrowthRef.current = nextMap;
      return;
    }

    const changed: { id: string; delta: number; seq: number }[] = [];
    for (const student of allStudents) {
      const before = previous.get(student.id);
      if (before !== undefined && before !== student.growth) {
        bubbleSeqRef.current += 1;
        changed.push({ id: student.id, delta: student.growth - before, seq: bubbleSeqRef.current });
      }
    }
    prevGrowthRef.current = nextMap;
    if (changed.length === 0) return;

    setBubbles((current) => {
      const next = { ...current };
      for (const item of changed) next[item.id] = { key: item.seq, delta: item.delta };
      return next;
    });

    for (const item of changed) {
      const existing = bubbleTimersRef.current.get(item.id);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        bubbleTimersRef.current.delete(item.id);
        setBubbles((current) => {
          if (current[item.id]?.key !== item.seq) return current;
          const next = { ...current };
          delete next[item.id];
          return next;
        });
      }, BUBBLE_DURATION_MS);
      bubbleTimersRef.current.set(item.id, timer);
    }
  }, [allStudents]);

  useEffect(
    () => () => {
      for (const timer of bubbleTimersRef.current.values()) window.clearTimeout(timer);
      bubbleTimersRef.current.clear();
    },
    [],
  );

  /* ---------- 退出只读：PIN / 确认 ---------- */
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const verifyingRef = useRef(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const exitButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    verifyingRef.current = verifying;
  }, [verifying]);

  const openExitFlow = useCallback(() => {
    const board = useAppStore.getState().snapshot?.settings.board;
    setPin('');
    setPinError(null);
    setVerifying(false);
    if (board?.pinHash !== null && board?.pinHash !== undefined && board.pinHash !== '') {
      setExitModal('pin');
    } else {
      setExitModal('confirm');
    }
  }, []);

  const closeExitModal = useCallback(() => {
    if (verifyingRef.current) return;
    setExitModal(null);
    setPin('');
    setPinError(null);
    setVerifying(false);
  }, []);

  useEffect(() => {
    if (exitModal !== 'pin') return;
    const timer = window.setTimeout(() => pinInputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [exitModal]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (modalOpenRef.current) {
        if (verifyingRef.current) return;
        event.preventDefault();
        setExitModal(null);
        setPin('');
        setPinError(null);
        setVerifying(false);
        window.setTimeout(() => exitButtonRef.current?.focus(), 30);
        return;
      }
      event.preventDefault();
      openExitFlow();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openExitFlow]);

  const handleExitConfirmed = useCallback(() => {
    setExitModal(null);
    setPin('');
    setPinError(null);
    navigate('/');
  }, [navigate]);

  const submitPin = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (verifyingRef.current) return;
      const board = useAppStore.getState().snapshot?.settings.board;
      const pinHash = board?.pinHash ?? null;
      const pinSalt = board?.pinSalt ?? '';
      if (pinHash === null || pinHash === '') {
        handleExitConfirmed();
        return;
      }
      if (!/^\d{4,6}$/.test(pin)) {
        setPinError('请输入 4–6 位数字 PIN');
        pinInputRef.current?.focus();
        return;
      }
      setVerifying(true);
      setPinError(null);
      try {
        const passed = await verifyPin(pin, pinHash, pinSalt);
        if (passed) {
          handleExitConfirmed();
        } else {
          setPinError('PIN 不正确，请重试');
          setPin('');
          window.setTimeout(() => pinInputRef.current?.focus(), 20);
        }
      } catch {
        setPinError('当前环境无法校验 PIN（Web Crypto 不可用），请更换现代浏览器后重试');
      } finally {
        setVerifying(false);
      }
    },
    [handleExitConfirmed, pin],
  );

  /* ---------- 派生展示值 ---------- */
  const statusText = syncStatusText(syncStatus.state);
  const statusTitle =
    syncStatus.error?.message ??
    `每 ${pollSeconds} 秒自动从本机数据库重新载入${persistence === 'memory' ? '（当前为仅内存模式）' : ''}`;
  const toolbarVisible = toolbarShown || focusWithin || exitModal !== null;
  const lastRefreshText = formatClock(lastRefreshAt.toISOString());
  const isEmpty = students.length === 0;

  return (
    <div
      className="cpb-root"
      onPointerMove={revealToolbar}
      onPointerDown={revealToolbar}
      onKeyDown={onRootKeyDown}
    >
      <header
        className={`cpb-toolbar${toolbarVisible ? '' : ' is-hidden'}`}
        aria-label="大屏工具栏"
        onFocusCapture={() => setFocusWithin(true)}
        onBlurCapture={onToolbarBlur}
      >
        <div className="cpb-left">
          <span className="cpb-brand" aria-hidden="true">
            <PawPrint strokeWidth={2.3} />
          </span>
          <div className="cpb-titles">
            <div className="cpb-class-name" title={currentClass?.name ?? '未选择班级'}>
              {currentClass?.name ?? '未选择班级'}
            </div>
            <div className="cpb-subline">
              <span className="cpb-term" title={termName}>
                <CalendarDays aria-hidden="true" />
                {termName}
              </span>
              <span className="cpb-readonly">
                <ShieldCheck aria-hidden="true" />
                只读展示
              </span>
            </div>
          </div>
        </div>

        <div className="cpb-right">
          <Clock />

          <span className="cpb-status" title={statusTitle}>
            <span className={`cpb-status-dot is-${syncStatus.state}`} aria-hidden="true" />
            {statusText}
          </span>

          <select
            className="cpb-select"
            aria-label="切换班级"
            value={boardClassId ?? ''}
            onChange={(event) => {
              const nextId = event.target.value;
              if (nextId === '') return;
              void updatePrefs({ boardClassId: nextId });
              revealToolbar();
            }}
            disabled={classes.length === 0}
            title="切换大屏展示的班级"
          >
            {classes.length === 0 ? <option value="">暂无班级</option> : null}
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>

          <div className="cpb-refresh-group">
            <button
              type="button"
              className="cpb-tool"
              onClick={() => {
                if (packState.failed) packState.retry();
                void refresh(true);
              }}
              disabled={refreshing}
              title={`立即从本机数据库重新载入（每 ${pollSeconds} 秒自动刷新一次）`}
            >
              <RefreshCw className={refreshing ? 'cpb-spin' : undefined} aria-hidden="true" />
              {refreshing ? '刷新中…' : '刷新'}
            </button>
            <span className="cpb-last-refresh cp-num" title="上一次成功从本机数据库载入的时间">
              上次刷新 {lastRefreshText}
            </span>
          </div>

          <button
            type="button"
            className="cpb-tool"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? '退出浏览器全屏' : '进入浏览器全屏（失败时可按 F11）'}
          >
            {isFullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            {isFullscreen ? '退出全屏' : '全屏'}
          </button>

          <button
            ref={exitButtonRef}
            type="button"
            className="cpb-tool cpb-tool-exit"
            onClick={openExitFlow}
            title="退出只读大屏（Esc）"
          >
            <LockKeyhole aria-hidden="true" />
            退出大屏
          </button>
        </div>
      </header>

      {isEmpty ? (
        <section className="cpb-empty" aria-label="大屏暂无学生">
          <div className="cpb-empty-icon" aria-hidden="true">
            <PawPrint strokeWidth={2.2} />
          </div>
          <h2>请先在教师端创建班级并添加学生</h2>
          <p>大屏仅用于展示学生的宠物成长，不提供任何编辑入口；添加班级与学生后，这里会自动出现宠物卡片。</p>
        </section>
      ) : (
        <main className="cpb-grid" aria-label={`${currentClass?.name ?? '当前班级'} 宠物卡片`}>
          {students.map((student) => (
            <StudentCard
              key={student.id}
              student={student}
              thresholds={thresholds}
              nameMode={nameMode}
              pet={petMap.get(student.petId) ?? null}
              bubble={bubbles[student.id]}
              packLoading={pack === null && !packState.failed}
            />
          ))}
        </main>
      )}

      {packState.failed ? (
        <div className="cpb-asset-note" role="status">
          宠物素材清单加载失败，已使用表情占位显示
        </div>
      ) : null}

      {exitModal === 'pin' ? (
        <div
          className="cpb-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeExitModal();
          }}
        >
          <div className="cpb-modal" role="dialog" aria-modal="true" aria-labelledby="cpb-pin-title">
            <div className="cpb-modal-head">
              <span className="cpb-modal-icon" aria-hidden="true">
                <LockKeyhole />
              </span>
              <h3 id="cpb-pin-title">退出只读大屏</h3>
            </div>
            <p className="cpb-modal-desc">大屏已设置 PIN 保护。请输入 4–6 位数字 PIN，验证通过后将返回教师端总览。</p>
            <form className="cpb-pin-form" onSubmit={(event) => void submitPin(event)} noValidate>
              <label className="cpb-field-label" htmlFor="cpb-pin-input">
                大屏 PIN（4–6 位数字）
              </label>
              <input
                ref={pinInputRef}
                id="cpb-pin-input"
                className={`cpb-pin-input${pinError !== null ? ' has-error' : ''}`}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={PIN_MAX_LENGTH}
                placeholder="••••"
                value={pin}
                onChange={(event) => {
                  const next = event.target.value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH);
                  setPin(next);
                  if (pinError !== null) setPinError(null);
                }}
                aria-invalid={pinError !== null ? true : undefined}
                aria-describedby={pinError !== null ? 'cpb-pin-error' : undefined}
                disabled={verifying}
              />
              {pinError !== null ? (
                <p id="cpb-pin-error" className="cpb-modal-error" role="alert">
                  <AlertTriangle aria-hidden="true" />
                  {pinError}
                </p>
              ) : null}
              <div className="cpb-modal-actions">
                <button
                  type="button"
                  className="cpb-modal-btn cpb-modal-btn-ghost"
                  onClick={closeExitModal}
                  disabled={verifying}
                >
                  取消
                </button>
                <button type="submit" className="cpb-modal-btn cpb-modal-btn-primary" disabled={verifying}>
                  {verifying ? '验证中…' : '退出大屏'}
                </button>
              </div>
              <p className="cpb-modal-hint">按 Esc 取消；连续输错可重新输入</p>
            </form>
          </div>
        </div>
      ) : null}

      {exitModal === 'confirm' ? (
        <div
          className="cpb-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeExitModal();
          }}
        >
          <div className="cpb-modal" role="dialog" aria-modal="true" aria-labelledby="cpb-confirm-title">
            <div className="cpb-modal-head">
              <span className="cpb-modal-icon is-warning" aria-hidden="true">
                <AlertTriangle />
              </span>
              <h3 id="cpb-confirm-title">尚未设置大屏 PIN，仍要退出吗？</h3>
            </div>
            <p className="cpb-modal-desc">
              退出后将返回教师端总览。建议在「设置 → 大屏」中设置大屏 PIN，防止学生在大屏上随意退出只读展示。
            </p>
            <div className="cpb-modal-actions">
              <button
                type="button"
                className="cpb-modal-btn cpb-modal-btn-ghost"
                onClick={closeExitModal}
                autoFocus
              >
                <X aria-hidden="true" />
                取消
              </button>
              <button type="button" className="cpb-modal-btn cpb-modal-btn-primary" onClick={handleExitConfirmed}>
                仍要退出
              </button>
            </div>
            <p className="cpb-modal-hint">按 Esc 取消</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
