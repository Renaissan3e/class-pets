/**
 * 测试辅助：确定性 ctx（时间/设备/ID 自增）与链式执行环境。
 */
import {
  applyCommand,
  createEmptySnapshot,
} from '../src/index';
import type {
  Command,
  CommandContext,
  CommandOutcome,
  DeviceRef,
  ID,
  Snapshot,
  Student,
} from '../src/index';

export const TEST_DEVICE: DeviceRef = { deviceId: 'dev_test', deviceName: '测试设备' };
export const T0 = '2026-12-30T09:00:00.000Z';
export const T1 = '2026-12-30T09:05:00.000Z';
export const T2 = '2026-12-30T09:10:00.000Z';
export const T3 = '2026-12-30T09:15:00.000Z';

export class TestEnv {
  snapshot: Snapshot;
  now: string = T0;
  seq = 0;
  device: DeviceRef = { ...TEST_DEVICE };

  constructor(options: { now?: string; termName?: string; termStartedAt?: string } = {}) {
    if (options.now) this.now = options.now;
    this.snapshot = createEmptySnapshot({
      now: this.now,
      termId: 'term_1',
      termName: options.termName ?? '2026 秋',
      termStartedAt: options.termStartedAt ?? '2026-09-01',
      newId: (prefix) => this.id(prefix),
    });
  }

  id(prefix: string): ID {
    this.seq += 1;
    return `${prefix}_${String(this.seq).padStart(4, '0')}`;
  }

  ctx(now?: string): CommandContext {
    if (now) this.now = now;
    return { now: this.now, device: { ...this.device }, newId: (prefix) => this.id(prefix) };
  }

  /** 应用命令并更新 env.snapshot（失败时 snapshot 保持原引用） */
  run<D = unknown>(command: Command, now?: string): { result: CommandOutcome<D>; snapshot: Snapshot } {
    const out = applyCommand(this.snapshot, command, this.ctx(now));
    this.snapshot = out.snapshot;
    return { result: out.result as CommandOutcome<D>, snapshot: out.snapshot };
  }

  /** 应用命令，失败则抛错（用于准备前置数据） */
  must<D = unknown>(command: Command, now?: string): D {
    const { result } = this.run<D>(command, now);
    if (!result.ok) throw new Error(`命令 ${command.type} 失败：${result.code} ${result.message}`);
    return result.data;
  }

  addClass(name: string): ID {
    return this.must<{ classId: ID }>({ type: 'class.add', name }).classId;
  }

  addStudent(classId: ID, englishName: string, extra: { chineseName?: string; studentNo?: string; petId?: string } = {}): ID {
    return this.must<{ studentId: ID }>({ type: 'student.add', classId, englishName, ...extra }).studentId;
  }

  student(id: ID): Student {
    const found = this.snapshot.students.find((item) => item.id === id);
    if (!found) throw new Error(`测试学生不存在：${id}`);
    return found;
  }

  byName(englishName: string): Student {
    const found = this.snapshot.students.find((item) => item.englishName === englishName);
    if (!found) throw new Error(`测试学生不存在：${englishName}`);
    return found;
  }

  /** 找到某班中由指定通用规则复制出的班级规则 id */
  classRuleId(classId: ID, libraryRuleId: ID): ID {
    const found = this.snapshot.rules.find(
      (item) => item.scope === classId && item.sourceRuleId === libraryRuleId,
    );
    if (!found) throw new Error(`班级规则不存在：${classId} / ${libraryRuleId}`);
    return found.id;
  }
}
