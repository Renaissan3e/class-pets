/** 导入解析/计划测试共用工具（非测试文件；vitest include 只匹配 *.test.ts） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createEmptySnapshot,
  applyCommand,
  nameKey,
  type Command,
  type CommandContext,
  type Snapshot,
  type Student,
} from '@class-pets/core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../../..');
export const FIXTURES_DIR = path.join(REPO_ROOT, 'fixtures', 'feedback');
export const GOLDEN_DIR = path.join(REPO_ROOT, 'fixtures', 'golden');

export const T0 = '2026-09-01T00:00:00.000Z';

export function readFixture(name: string): ArrayBuffer {
  const buf = fs.readFileSync(path.join(FIXTURES_DIR, name));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

export function readGolden<T = unknown>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, name), 'utf-8')) as T;
}

let idSeq = 0;
export function makeCtx(now: string = T0): CommandContext {
  return {
    now,
    device: { deviceId: 'dev_test', deviceName: '测试设备' },
    newId: (prefix: string) => {
      idSeq += 1;
      return `${prefix}_${idSeq}`;
    },
  };
}

export function run(snapshot: Snapshot, command: Command, ctx: CommandContext = makeCtx()): Snapshot {
  const applied = applyCommand(snapshot, command, ctx);
  if (!applied.result.ok) throw new Error(`command ${command.type} failed: ${applied.result.message}`);
  return applied.snapshot;
}

export interface RosterStudent {
  englishName: string;
  chineseName?: string;
  petId?: string;
}

/** 建一个带班级 + 在读学生的快照（通过标准命令；学生 growth 默认 0） */
export function snapshotWithClass(
  className: string,
  roster: RosterStudent[],
  options: { growth?: Record<string, number> } = {},
): { snapshot: Snapshot; classId: string; students: Student[] } {
  let snapshot = createEmptySnapshot({ now: T0, termStartedAt: '2026-09-01' });
  const ctx = makeCtx();
  snapshot = run(snapshot, { type: 'class.add', name: className }, ctx);
  const classId = snapshot.classes[0]?.id as string;
  if (roster.length > 0) {
    snapshot = run(
      snapshot,
      {
        type: 'student.bulkAdd',
        classId,
        items: roster.map((s) => ({
          englishName: s.englishName,
          ...(s.chineseName !== undefined ? { chineseName: s.chineseName } : {}),
          petId: s.petId ?? 'panda',
        })),
      },
      ctx,
    );
  }
  if (options.growth) {
    const next = structuredClone(snapshot);
    for (const student of next.students) {
      const g = options.growth[student.englishName];
      if (g !== undefined) student.growth = g;
    }
    snapshot = next;
  }
  const students = snapshot.students.filter((s) => s.classId === classId && s.active);
  return { snapshot, classId, students };
}

export interface GoldenRow {
  row: number;
  student: string;
  chineseName: string | null;
  effectsSummary: Record<string, number>;
  ruleTotals: { key: string; ruleId: string; name: string; points: number }[];
  requestedDelta: number;
}

export interface GoldenDoc {
  file: string;
  sheet: string;
  lessonNo: number;
  lessonNoSource: string | null;
  titleLessonNo: number | null;
  sheetNameLessonNo: number | null;
  lessonNoConflict: boolean;
  title: string;
  columns: { letter: string; header: string; policy: string }[];
  visibleRows: GoldenRow[];
  hiddenSkipped: string[];
  hiddenRows: number[];
  visibleCount: number;
  hiddenCount: number;
  visibleTotal: number;
  warnings: string[];
}

export function rosterFromGolden(doc: GoldenDoc): RosterStudent[] {
  // 可见 + 隐藏学生（隐藏名字从 JSON 的 hiddenRows 无法直接映射，用 parsed 结果补齐时由调用方处理）
  return doc.visibleRows.map((r) => ({ englishName: r.student, petId: 'panda' }));
}

export function studentByName(students: Student[], name: string): Student {
  const key = nameKey(name);
  const found = students.find((s) => nameKey(s.englishName) === key);
  if (!found) throw new Error(`student not found: ${name}`);
  return found;
}
