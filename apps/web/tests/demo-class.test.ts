/**
 * 统一演示班级（features/demo/demoClass.ts）单测：
 * 总览页与导入页共用同一个 11 人脱敏演示班（对应 ruixue-l16-single.xlsx 可见行 / 黄金 +19）；
 * 反复点击幂等复用、只补缺失学生、不预置分数、不建第二个演示班。
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ClassData, Snapshot, StudentBulkAddData } from '@class-pets/core';
import { resetLocalDatabase } from '../src/db/database';
import { resetAppStore, useAppStore } from '../src/store/appStore';
import {
  DEMO_CLASS_NAME,
  DEMO_FALLBACK_PET_IDS,
  DEMO_ROSTER,
  LEGACY_DEMO_CLASS_NAMES,
  ensureDemoClass,
} from '../src/features/demo/demoClass';

async function boot(): Promise<void> {
  resetAppStore();
  await resetLocalDatabase();
  await useAppStore.getState().init();
}

async function storedSnapshot(): Promise<Snapshot> {
  const state = useAppStore.getState();
  if (state.snapshot === null) throw new Error('snapshot 未初始化');
  return state.snapshot;
}

beforeEach(async () => {
  await boot();
});

describe('ensureDemoClass（总览页 / 导入页共用的统一演示班）', () => {
  it('首次调用：创建「演示班级」+ 11 名脱敏假名学生（与 golden 名单一致），不预置分数/批次，并设为当前班', async () => {
    const result = await ensureDemoClass();
    expect(result).toMatchObject({ ok: true, createdClass: true, addedStudentCount: 11, totalStudentCount: 11 });

    expect(DEMO_CLASS_NAME).toBe('演示班级');
    const snapshot = await storedSnapshot();
    expect(snapshot.classes).toHaveLength(1);
    expect(snapshot.classes[0]).toMatchObject({ id: result.classId, name: DEMO_CLASS_NAME });
    expect(snapshot.classes[0]?.archived).toBeUndefined();

    const students = snapshot.students.filter((s) => s.classId === result.classId && s.active);
    expect(students.map((s) => s.englishName)).toEqual([
      'Ava', 'Ben', 'Cara', 'Drew', 'Fay', 'Gus', 'Ivan', 'Jade', 'Kai', 'Milo', 'Nora',
    ]);
    expect(students.map((s) => s.chineseName)).toEqual([
      '安然', '贝宁', '晨星', '丁一', '恩泽', '方舟', '涵月', '嘉木', '可心', '明轩', '宁远',
    ]);
    expect(DEMO_ROSTER).toHaveLength(11);
    // 不预置任何分数或批次（导入 ruixue-l16-single.xlsx 后才会得到黄金 +19）
    expect(snapshot.batches).toEqual([]);
    expect(students.every((s) => s.growth === 0 && s.active)).toBe(true);
    expect(students.every((s) => DEMO_FALLBACK_PET_IDS.includes(s.petId))).toBe(true);
    expect(new Set(students.map((s) => s.petId)).size).toBe(11);
    expect(students.map((s) => s.sortOrder)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

    expect(useAppStore.getState().devicePrefs.currentClassId).toBe(result.classId);
    expect(useAppStore.getState().syncMeta.dirty).toBe(true);
  });

  it('重复调用幂等：复用同一个演示班（createdClass=false、不新增学生、不报「班级已存在」、不产生第二个班）', async () => {
    const first = await ensureDemoClass(['panda', 'fox']);
    const snapshotAfterFirst = await storedSnapshot();
    const second = await ensureDemoClass(['panda', 'fox']);
    const third = await ensureDemoClass();

    expect(second).toEqual({ ok: true, classId: first.classId, createdClass: false, addedStudentCount: 0, totalStudentCount: 11 });
    expect(third).toMatchObject({ ok: true, classId: first.classId, createdClass: false, addedStudentCount: 0, totalStudentCount: 11 });

    const snapshot = await storedSnapshot();
    expect(snapshot.classes).toHaveLength(1);
    expect(snapshot.students).toHaveLength(11);
    expect(snapshot.classes).toEqual(snapshotAfterFirst.classes);
    expect(snapshot.students).toEqual(snapshotAfterFirst.students);
    // 按传入的宠物池循环分配（panda, fox, panda, …）
    expect(snapshot.students.map((s) => s.petId).slice(0, 4)).toEqual(['panda', 'fox', 'panda', 'fox']);
  });

  it('演示班已存在但名单不全（含已有自定义宠物/成长值）：只补缺失学生并保留原学生', async () => {
    const className = DEMO_CLASS_NAME;
    const created = await useAppStore.getState().dispatch<ClassData>({ type: 'class.add', name: className });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const classId = created.data.classId;

    const bulk = await useAppStore.getState().dispatch<StudentBulkAddData>({
      type: 'student.bulkAdd',
      classId,
      items: [{ englishName: 'Ava', chineseName: '安然', petId: 'custom-pet' }, { englishName: 'Ben', petId: 'custom-pet' }],
    });
    expect(bulk.ok).toBe(true);
    if (!bulk.ok) return;
    // 给已有学生一点成长值，验证复用时不重置
    const scored = await useAppStore.getState().dispatch({ type: 'score.custom', points: 3, reason: '保留测试', studentIds: [bulk.data.studentIds[0] as string] });
    expect(scored.ok).toBe(true);

    const result = await ensureDemoClass(['panda', 'fox']);
    expect(result).toMatchObject({ ok: true, classId, createdClass: false, addedStudentCount: 9, totalStudentCount: 11 });

    const snapshot = await storedSnapshot();
    expect(snapshot.classes).toHaveLength(1);
    const students = snapshot.students.filter((s) => s.classId === classId && s.active);
    expect(students).toHaveLength(11);
    expect(students.map((s) => s.englishName)).toEqual([
      'Ava', 'Ben', 'Cara', 'Drew', 'Fay', 'Gus', 'Ivan', 'Jade', 'Kai', 'Milo', 'Nora',
    ]);
    const ava = students.find((s) => s.englishName === 'Ava');
    expect(ava).toMatchObject({ petId: 'custom-pet', chineseName: '安然', growth: 3 });
    expect(students.filter((s) => s.petId === 'custom-pet').map((s) => s.englishName)).toEqual(['Ava', 'Ben']);
    expect(snapshot.batches).toHaveLength(1); // 仅前面那条自定义批次，演示班不产生预置批次
  });

  it('兼容旧名演示班：发现旧名活跃班时用 class.rename 改名为「演示班级」并复用，不产生重复班', async () => {
    const legacyName = LEGACY_DEMO_CLASS_NAMES[0] as string;
    expect(legacyName).not.toBe(DEMO_CLASS_NAME);
    const created = await useAppStore.getState().dispatch<ClassData>({ type: 'class.add', name: legacyName });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const legacyId = created.data.classId;
    const bulk = await useAppStore.getState().dispatch<StudentBulkAddData>({
      type: 'student.bulkAdd',
      classId: legacyId,
      items: [{ englishName: 'Ava', chineseName: '安然', petId: 'custom-pet' }],
    });
    expect(bulk.ok).toBe(true);
    if (!bulk.ok) return;
    const scored = await useAppStore
      .getState()
      .dispatch({ type: 'score.custom', points: 5, reason: '旧演示班保留', studentIds: [bulk.data.studentIds[0] as string] });
    expect(scored.ok).toBe(true);

    const result = await ensureDemoClass(['panda', 'fox']);
    expect(result).toMatchObject({
      ok: true,
      classId: legacyId,
      createdClass: false,
      renamedLegacy: true,
      addedStudentCount: 10,
      totalStudentCount: 11,
    });

    const snapshot = await storedSnapshot();
    expect(snapshot.classes).toHaveLength(1);
    expect(snapshot.classes[0]).toMatchObject({ id: legacyId, name: DEMO_CLASS_NAME });
    const students = snapshot.students.filter((s) => s.classId === legacyId && s.active);
    expect(students).toHaveLength(11);
    const ava = students.find((s) => s.englishName === 'Ava');
    expect(ava).toMatchObject({ petId: 'custom-pet', chineseName: '安然', growth: 5 });
    expect(useAppStore.getState().devicePrefs.currentClassId).toBe(legacyId);

    // 再次调用：已改名，不再触发 renamedLegacy，仍然只复用同一个班
    const again = await ensureDemoClass();
    expect(again).toEqual({ ok: true, classId: legacyId, createdClass: false, addedStudentCount: 0, totalStudentCount: 11 });
    expect((await storedSnapshot()).classes).toHaveLength(1);
  });

  it('演示班学生被删除后可补齐；若同名班级已归档则新建演示班（不复活归档班）', async () => {
    const first = await ensureDemoClass();
    const snapshot = await storedSnapshot();
    const nora = snapshot.students.find((s) => s.englishName === 'Nora');
    expect(nora).toBeDefined();
    // Nora 无批次 → 彻底删除
    const removed = await useAppStore.getState().dispatch<{ hardDeleted: boolean }>({ type: 'student.delete', studentId: nora!.id });
    expect(removed).toMatchObject({ ok: true, data: { hardDeleted: true } });
    expect((await storedSnapshot()).students.filter((s) => s.active)).toHaveLength(10);

    const refill = await ensureDemoClass();
    expect(refill).toMatchObject({ ok: true, classId: first.classId, createdClass: false, addedStudentCount: 1, totalStudentCount: 11 });
    const afterRefill = await storedSnapshot();
    const names = afterRefill.students.filter((s) => s.classId === first.classId && s.active).map((s) => s.englishName);
    expect(names).toHaveLength(11);
    expect(names).toContain('Nora');

    // 归档当前演示班后：同名归档班不占用名称，ensureDemoClass 新建一个 active 演示班
    const archived = await useAppStore.getState().dispatch({ type: 'class.delete', classId: first.classId as string });
    expect(archived.ok).toBe(true);
    const fresh = await ensureDemoClass();
    expect(fresh).toMatchObject({ ok: true, createdClass: true, addedStudentCount: 11, totalStudentCount: 11 });
    expect(fresh.classId).not.toBe(first.classId);
    const finalSnapshot = await storedSnapshot();
    expect(finalSnapshot.classes.filter((c) => c.archived !== true).map((c) => c.name)).toEqual([DEMO_CLASS_NAME]);
  });
});
