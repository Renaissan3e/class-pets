/**
 * 设置页（/settings）：标签页分区
 *  A 加减分规则 · B 成长曲线 · C 导入计分 · D 大屏与显示 · E 云同步（本地版只读占位）· F 数据与备份 · G 关于
 * 所有写操作都走 store.dispatch（core 纯函数命令），错误以 inline + toast 显示。
 */
import { useRef, useState, type KeyboardEvent } from 'react';
import {
  CloudOff,
  DatabaseBackup,
  FileSpreadsheet,
  Info,
  ListChecks,
  MonitorPlay,
  Settings2,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { AboutSection } from './AboutSection';
import { BoardSection } from './BoardSection';
import { DataSection } from './DataSection';
import { GrowthSection } from './GrowthSection';
import { ImportScoringSection } from './ImportScoringSection';
import { RulesSection } from './RulesSection';
import { SyncSection } from './SyncSection';
import './settings.css';

type TabId = 'rules' | 'growth' | 'import' | 'board' | 'sync' | 'data' | 'about';

interface TabDef {
  id: TabId;
  label: string;
  icon: LucideIcon;
}

const TABS: TabDef[] = [
  { id: 'rules', label: '加减分规则', icon: ListChecks },
  { id: 'growth', label: '成长曲线', icon: TrendingUp },
  { id: 'import', label: '导入计分', icon: FileSpreadsheet },
  { id: 'board', label: '大屏与显示', icon: MonitorPlay },
  { id: 'sync', label: '云同步', icon: CloudOff },
  { id: 'data', label: '数据与备份', icon: DatabaseBackup },
  { id: 'about', label: '关于', icon: Info },
];

export default function SettingsPage() {
  const snapshot = useAppStore((state) => state.snapshot);
  const backups = useAppStore((state) => state.backups);
  const [activeTab, setActiveTab] = useState<TabId>('rules');
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  if (snapshot === null) {
    return (
      <div className="cp-card cp-empty">
        <h3>正在载入设置…</h3>
        <p>请稍候，本机数据载入后会自动显示。</p>
      </div>
    );
  }

  const activeRules = snapshot.rules.filter((rule) => !rule.archived).length;
  const tabBadge: Partial<Record<TabId, string>> = {
    rules: `${activeRules}/${snapshot.rules.length}`,
    data: backups.length > 0 ? `${backups.length} 份备份` : undefined,
  };

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else nextIndex = TABS.length - 1;
    const nextTab = TABS[nextIndex]!;
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  }

  return (
    <div className="cp-set-page">
      <header className="cp-set-header">
        <div>
          <span className="cp-eyebrow">
            <Settings2 size={14} aria-hidden="true" />
            SETTINGS · 设置
          </span>
          <h2>设置</h2>
          <p>
            规则库、成长曲线、导入计分、大屏 PIN 与显示、本机备份都在这里管理。当前学期「{snapshot.term.name}」· {snapshot.classes.length} 个班级 ·{' '}
            {snapshot.students.length} 名学生；所有修改即时写入本机 IndexedDB。
          </p>
        </div>
      </header>

      <div className="cp-set-tabs" role="tablist" aria-label="设置分区">
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[tab.id] = node;
              }}
              type="button"
              role="tab"
              id={`cp-set-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`cp-set-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`cp-set-tab${selected ? ' is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{tab.label}</span>
              {tabBadge[tab.id] !== undefined ? <span className="cp-set-tab-badge">{tabBadge[tab.id]}</span> : null}
            </button>
          );
        })}
      </div>

      <div
        className="cp-set-panel"
        role="tabpanel"
        id={`cp-set-panel-${activeTab}`}
        aria-labelledby={`cp-set-tab-${activeTab}`}
        tabIndex={-1}
      >
        {activeTab === 'rules' ? <RulesSection /> : null}
        {activeTab === 'growth' ? <GrowthSection /> : null}
        {activeTab === 'import' ? <ImportScoringSection /> : null}
        {activeTab === 'board' ? <BoardSection /> : null}
        {activeTab === 'sync' ? <SyncSection /> : null}
        {activeTab === 'data' ? <DataSection /> : null}
        {activeTab === 'about' ? <AboutSection /> : null}
      </div>
    </div>
  );
}
