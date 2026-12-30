import { PlaceholderPage } from '../../components/PlaceholderPage';

/** /board 课堂大屏 —— 占位页（后续由 Agent D 实现 features/board） */
export default function BoardPage() {
  return (
    <PlaceholderPage
      title="课堂大屏"
      description="只读宠物卡片墙：每只宠物 8 阶段（Lv.1–Lv.8 每级一张图），本级进度条与成长值；默认只读，PIN 解锁后才进入教师端。"
      routePath="#/board"
      owner="apps/web/src/features/board/（Agent D）"
      next={{ to: '/pets', label: '浏览宠物图鉴' }}
      planned={[
        '卡片网格自适应 4–6 列；1920×1080 与 4K 下 30 名学生一屏不横向滚动',
        '宠物 8 阶段素材：petIndex = level − 1；缺失图片降级为 emoji 占位',
        '工具栏静止 3 秒淡出；全屏按钮；PIN 退出只读（SHA-256(salt+pin)）',
        '同步引擎接入后：轮询 interval 取 settings.board.pollSeconds（15–300s，默认 45s）',
        '成长值变化气泡 +N / −N 保留 5 秒（无音效 / 无全屏动画）',
      ]}
    />
  );
}
