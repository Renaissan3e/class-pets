/**
 * 统一演示班级（总览页「载入演示数据」与批量导入页「一键载入演示班级」共用）
 *
 *  - 班级名：演示班级（旧版名为「E4 睿学WX7（演示）」，发现旧名活跃班时通过 class.rename 改名复用，不新建重复班）
 *  - 11 名脱敏假名学生，名单与历史样例 / 黄金数据的 11 个可见行保持一致（隐藏行 Hana / Lena 不在名单中）；
 *  - 不写入任何预置分数：可复制英文名后粘贴分数体验批量加分；
 *  - 幂等：演示班已存在时复用（只补缺失学生），重复点击不会报「班级已存在」，也不会建出第二个演示班；
 *  - 所有写入都走正式命令（class.add / student.bulkAdd）与 IndexedDB 事务，并设为当前班。
 */
import type { ClassData, StudentBulkAddData } from '@class-pets/core';
import { useAppStore } from '../../store/appStore';
import { activeClasses, activeStudents } from '../../store/selectors';

export const DEMO_CLASS_NAME = '演示班级';

/** 旧版演示班名（兼容已有本机数据：ensureDemoClass 发现旧名活跃班时改名复用，不建重复班） */
export const LEGACY_DEMO_CLASS_NAMES: readonly string[] = ['E4 睿学WX7（演示）'];

export interface DemoStudent {
  englishName: string;
  chineseName: string;
}

/** 与历史样例可见行 / 黄金数据假名一一对应（不要改顺序与拼写） */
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
  /** true = 发现旧名演示班并通过 class.rename 改名为「演示班级」后复用 */
  renamedLegacy?: boolean;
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

  const activeBefore = activeClasses(store.snapshot);
  let classId = activeBefore.find((item) => item.name === DEMO_CLASS_NAME)?.id;
  let createdClass = false;
  let renamedLegacy = false;
  if (classId === undefined) {
    const legacy = activeBefore.find((item) => LEGACY_DEMO_CLASS_NAMES.includes(item.name));
    if (legacy !== undefined) {
      const renamed = await store.dispatch<ClassData>({
        type: 'class.rename',
        classId: legacy.id,
        name: DEMO_CLASS_NAME,
      });
      if (renamed.ok) {
        classId = legacy.id;
        renamedLegacy = true;
      } else {
        // 改名失败（如并发下已存在新名班级）：若新名班已出现则复用；否则明确报错，不新建重复班
        const refreshed = useAppStore.getState().snapshot;
        const target =
          refreshed === null
            ? undefined
            : activeClasses(refreshed).find((item) => item.name === DEMO_CLASS_NAME);
        if (target !== undefined) {
          classId = target.id;
        } else {
          return { ok: false, message: `旧演示班重命名失败：${renamed.message}` };
        }
      }
    }
  }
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

  return {
    ok: true,
    classId,
    createdClass,
    addedStudentCount,
    totalStudentCount,
    ...(renamedLegacy ? { renamedLegacy: true } : {}),
  };
}
