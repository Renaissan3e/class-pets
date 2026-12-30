/**
 * 统一演示班级（总览页「载入演示数据」与反馈表导入页「一键载入演示班级」共用）
 *
 *  - 班级名：E4 睿学WX7（演示）
 *  - 11 名脱敏假名学生，英文名/中文名与 fixtures/feedback/ruixue-l16-single.xlsx 的 11 个可见行
 *    及 fixtures/golden/ruixue-l16.json 完全一致（隐藏行 Hana / Lena 不在名单中，导入后黄金合计 +19）；
 *  - 不写入任何预置分数：导入 ruixue-l16-single.xlsx 后成长值即与黄金数据逐人一致；
 *  - 幂等：演示班已存在时复用（只补缺失学生），重复点击不会报「班级已存在」，也不会建出第二个演示班；
 *  - 所有写入都走正式命令（class.add / student.bulkAdd）与 IndexedDB 事务，并设为当前班。
 */
import type { ClassData, StudentBulkAddData } from '@class-pets/core';
import { useAppStore } from '../../store/appStore';
import { activeClasses, activeStudents } from '../../store/selectors';

export const DEMO_CLASS_NAME = 'E4 睿学WX7（演示）';

export interface DemoStudent {
  englishName: string;
  chineseName: string;
}

/** 与 ruixue-l16-single.xlsx 可见行 / golden 假名一一对应（不要改顺序与拼写） */
export const DEMO_ROSTER: readonly DemoStudent[] = [
  { englishName: 'Ava', chineseName: '安然' },
  { englishName: 'Ben', chineseName: '贝宁' },
  { englishName: 'Cara', chineseName: '晨星' },
  { englishName: 'Drew', chineseName: '丁一' },
  { englishName: 'Fay', chineseName: '恩泽' },
  { englishName: 'Gus', chineseName: '方舟' },
  { englishName: 'Ivan', chineseName: '涵月' },
  { englishName: 'Jade', chineseName: '嘉木' },
  { englishName: 'Kai', chineseName: '可心' },
  { englishName: 'Milo', chineseName: '明轩' },
  { englishName: 'Nora', chineseName: '宁远' },
];

/** 素材包加载失败时用于演示班的宠物 id 兜底池（均存在于 public/pets/pets.json） */
export const DEMO_FALLBACK_PET_IDS: readonly string[] = [
  'llama',
  'panda',
  'koel-duck',
  'border-collie',
  'westie',
  'parrot',
  'silver-cat',
  'rabbit',
  'lamb',
  'pig',
  'poodle',
  'corgi',
];

export interface EnsureDemoClassResult {
  ok: boolean;
  message?: string;
  classId?: string;
  /** true = 本次新建了演示班；false = 复用了已存在的演示班 */
  createdClass?: boolean;
  /** 本次新增的学生数（复用时不重复添加已有学生） */
  addedStudentCount?: number;
  /** 演示班当前在读学生总数 */
  totalStudentCount?: number;
}

/**
 * 确保演示班级存在且名单齐全，并设为当前班。
 * @param petIdsPool 宠物 id 池（按顺序循环分配）；缺省/为空时使用 DEMO_FALLBACK_PET_IDS
 */
export async function ensureDemoClass(petIdsPool?: readonly string[]): Promise<EnsureDemoClassResult> {
  const pool = petIdsPool !== undefined && petIdsPool.length > 0 ? petIdsPool : DEMO_FALLBACK_PET_IDS;
  const store = useAppStore.getState();
  if (store.snapshot === null) return { ok: false, message: '本地数据尚未载入完成，请稍后重试' };

  let classId = activeClasses(store.snapshot).find((item) => item.name === DEMO_CLASS_NAME)?.id;
  let createdClass = false;
  if (classId === undefined) {
    const created = await store.dispatch<ClassData>({ type: 'class.add', name: DEMO_CLASS_NAME });
    if (!created.ok) return { ok: false, message: created.message };
    classId = created.data.classId;
    createdClass = true;
  }

  const snapshot = useAppStore.getState().snapshot;
  const existingNames = new Set(
    (snapshot === null ? [] : activeStudents(snapshot, classId)).map((student) => student.englishName.toLowerCase()),
  );
  const items = DEMO_ROSTER.filter((student) => !existingNames.has(student.englishName.toLowerCase())).map(
    (student, index) => ({
      englishName: student.englishName,
      chineseName: student.chineseName,
      petId: pool[(existingNames.size + index) % pool.length] as string,
    }),
  );

  let addedStudentCount = 0;
  if (items.length > 0) {
    const bulk = await useAppStore.getState().dispatch<StudentBulkAddData>({
      type: 'student.bulkAdd',
      classId,
      items,
    });
    if (!bulk.ok) return { ok: false, message: bulk.message, classId, createdClass };
    addedStudentCount = bulk.data.studentIds.length;
  }

  await useAppStore.getState().updatePrefs({ currentClassId: classId });
  const finalSnapshot = useAppStore.getState().snapshot;
  const totalStudentCount = finalSnapshot === null ? addedStudentCount : activeStudents(finalSnapshot, classId).length;

  return { ok: true, classId, createdClass, addedStudentCount, totalStudentCount };
}
