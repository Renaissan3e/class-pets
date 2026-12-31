/**
 * 设置 → 关于（docs/ui-redesign-plan.md E.9）：版本、schemaVersion、素材授权说明、本地运行说明与运行时统计。
 * 平面信息卡（无浮起盒、无深色代码块、无紫底 banner）；文案口径与原实现一致。
 */
import { BookOpen, HeartHandshake, Info, PawPrint, Terminal } from 'lucide-react';
import { SCHEMA_VERSION } from '@class-pets/core';
import { useAppStore } from '../../store/appStore';

const APP_VERSION = 'v0.1.0';

export function AboutSection() {
  const snapshot = useAppStore((state) => state.snapshot);
  const persistence = useAppStore((state) => state.persistence);

  const activeStudents = snapshot ? snapshot.students.filter((student) => student.active).length : 0;
  const activeRules = snapshot ? snapshot.rules.filter((rule) => !rule.archived).length : 0;

  return (
    <div className="cp-set-stack">
      <section className="cp-card cp-set-card" aria-label="应用信息">
        <div className="cp-set-card-head">
          <div>
            <h3 className="cp-set-card-title">
              <PawPrint size={18} aria-hidden="true" />
              班级宠物（Class Pets）· 本地版 {APP_VERSION}
            </h3>
            <p className="cp-set-card-desc">
              面向英语老师自用的班级积分宠物养成网站：自定义加减分规则、粘贴「英文名 + 分数」批量加分、8 级成长曲线、8 阶段授权宠物素材、大屏展示、本机备份与学期一键归档。
            </p>
          </div>
          <span className="cp-badge cp-badge-primary">本地优先 · 无账号 · 无外网依赖</span>
        </div>

        <dl className="cp-set-kv">
          <div>
            <dt>应用版本</dt>
            <dd>
              {APP_VERSION} · 本地版（Local-first）
            </dd>
          </div>
          <div>
            <dt>快照 schemaVersion</dt>
            <dd>
              当前支持 <strong className="cp-num">v{SCHEMA_VERSION}</strong>
              {snapshot ? (
                <>
                  {' '}
                  · 本机快照 <strong className="cp-num">v{snapshot.schemaVersion}</strong>（revision{' '}
                  <strong className="cp-num">{snapshot.revision}</strong>）
                </>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>本机存储</dt>
            <dd>
              {persistence === 'indexeddb'
                ? 'IndexedDB（数据库 class-pets：kv 快照 / 应用状态 / 设备偏好 + backups 本机备份）'
                : persistence === 'memory'
                  ? '仅内存模式（IndexedDB 不可用，刷新后数据丢失）'
                  : '载入中…'}
            </dd>
          </div>
          <div>
            <dt>当前数据</dt>
            <dd>
              {snapshot ? (
                <>
                  <strong className="cp-num">{snapshot.classes.filter((item) => item.archived !== true).length}</strong> 个班级 ·{' '}
                  <strong className="cp-num">{activeStudents}</strong> 名在读学生 ·{' '}
                  <strong className="cp-num">{snapshot.batches.length}</strong> 个批次 ·{' '}
                  <strong className="cp-num">{snapshot.archives.length}</strong> 个归档 ·{' '}
                  <strong className="cp-num">
                    {activeRules}/{snapshot.rules.length}
                  </strong>{' '}
                  条启用规则
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div className="cp-set-kv-full">
            <dt>技术栈</dt>
            <dd>React + Vite + TypeScript · Zustand · Dexie（IndexedDB）· SheetJS（xlsx）· @class-pets/core 纯函数命令</dd>
          </div>
        </dl>
      </section>

      <section className="cp-card cp-set-card" aria-label="素材授权说明">
        <h4 className="cp-set-subtitle">
          <HeartHandshake size={17} aria-hidden="true" />
          宠物素材来源与授权
        </h4>
        <ul className="cp-set-list">
          <li>
            宠物阶段图、蛋图与 <code>pets.json</code> 来自参考站 <strong>酷课堂™ 班级宠物园</strong>（kuketang.cn/pet-garden），素材包共 47 只宠物 × 8 阶段（Lv.1–Lv.8 每级一张图）。
          </li>
          <li>
            <strong>用户已获参考站作者授权</strong>在本项目中使用其宠物素材，仅限本项目使用；不得将素材单独再分发、转售或用于其他项目。
          </li>
          <li>
            素材已全部下载到本地静态包 <code>apps/web/public/pets/</code>，运行时不请求参考站；缺失图片时界面降级为 emoji 占位。
          </li>
          <li>
            完整来源、授权记录与处理说明见 <code>apps/web/public/pets/LICENSE.md</code> 与 <code>docs/pets-sources.md</code>；建议保留与作者的原始授权沟通记录一并归档。
          </li>
        </ul>
      </section>

      <section className="cp-card cp-set-card" aria-label="本地运行说明">
        <h4 className="cp-set-subtitle">
          <Terminal size={17} aria-hidden="true" />
          本地运行与文档
        </h4>
        <div className="cp-set-about-grid">
          <div>
            <p className="cp-set-strong-label">运行（开发）</p>
            <pre className="cp-set-code-block">{'npm install\nnpm run dev'}</pre>
            <p className="cp-field-hint">启动 Vite 开发服务器（默认 http://127.0.0.1:5173），数据写入当前浏览器的 IndexedDB。</p>
          </div>
          <div>
            <p className="cp-set-strong-label">构建与预览</p>
            <pre className="cp-set-code-block">{'npm run typecheck\nnpm run build\nnpm run preview'}</pre>
            <p className="cp-field-hint">产物输出到 apps/web/dist，使用 HashRouter，可部署在任意静态路径（如 GitHub Pages）。</p>
          </div>
        </div>
        <ul className="cp-set-list cp-set-list-tight cp-set-about-list">
          <li>
            <BookOpen size={14} aria-hidden="true" /> 数据只保存在本机浏览器；换设备或清理浏览器前，请在「数据与备份」中导出完整 JSON。
          </li>
          <li>本工具为纯本地加分统计工具：无需账号、无需服务器、不联网，所有数据只保存在当前浏览器中。</li>
          <li>功能说明与数据格式见 docs/ 目录；宠物素材说明见 docs/pets-sources.md。</li>
        </ul>
      </section>

      <p className="cp-helper cp-set-about-note">
        <Info size={14} aria-hidden="true" />
        <span>
          版本说明：{APP_VERSION} 为首个可用版本（纯本地工具），已包含规则库、成长曲线、粘贴批量加分、大屏 PIN / 轮询、显示名、JSON 导入导出、XLSX 导出、本机备份与恢复、清除本机数据、学期归档与开启新学期，以及 PWA 安装、离线壳与版本更新提示。数据只保存在当前浏览器；换设备请在「数据与备份」中导出 JSON 后再导入。
        </span>
      </p>
    </div>
  );
}
