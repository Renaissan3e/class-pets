import { describe, expect, it } from 'vitest';
import {
  canonicalStringify,
  hashPayload,
  sha256Hex,
  shortHashHex,
  snapshotHash,
} from '../src/index';
import { TestEnv } from './helpers';

describe('canonicalStringify 稳定序列化', () => {
  it('对象键顺序不影响结果', () => {
    expect(canonicalStringify({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
    expect(canonicalStringify({ a: 2, b: 1 })).toBe(canonicalStringify({ b: 1, a: 2 }));
    expect(canonicalStringify({ nested: { z: 1, y: [{ b: 1, a: 2 }] } })).toBe(
      '{"nested":{"y":[{"a":2,"b":1}],"z":1}}',
    );
  });

  it('省略 undefined 对象属性；数组内 undefined → null；-0 → 0', () => {
    expect(canonicalStringify({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(canonicalStringify([1, undefined, 2])).toBe('[1,null,2]');
    expect(canonicalStringify(-0)).toBe('0');
    expect(canonicalStringify('中文"\\\n')).toBe(JSON.stringify('中文"\\\n'));
  });

  it('数组顺序敏感；非有限数值抛出错误', () => {
    expect(canonicalStringify([1, 2])).not.toBe(canonicalStringify([2, 1]));
    expect(() => canonicalStringify({ a: Number.NaN })).toThrow();
    expect(() => canonicalStringify(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe('SHA-256 与快照 / 载荷哈希', () => {
  it('sha256Hex("abc") 为已知向量', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('sha256Hex 支持 Uint8Array；shortHashHex 取前 N 位', async () => {
    const bytes = new TextEncoder().encode('abc');
    expect(await sha256Hex(bytes)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await shortHashHex('abc')).toBe('ba7816bf8f01cfea');
    expect(await shortHashHex(bytes, 8)).toBe('ba7816bf');
  });

  it('hashPayload：相同逻辑载荷得到相同哈希；值变化则哈希变化', async () => {
    const a = await hashPayload({ rows: [{ name: 'Ada', values: [1, 2] }], colors: { oral: 'red' } });
    const b = await hashPayload({ colors: { oral: 'red' }, rows: [{ values: [1, 2], name: 'Ada' }] });
    const c = await hashPayload({ rows: [{ name: 'Ada', values: [1, 2] }], colors: { oral: 'none' } });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('snapshotHash：与键顺序无关；数据变化则变化', async () => {
    const env = new TestEnv();
    const cls = env.addClass('好学');
    env.addStudent(cls, 'Ada', { petId: 'cat' });
    const h1 = await snapshotHash(env.snapshot);

    // 键顺序不同的等价快照（反转顶层键）
    const reordered = Object.fromEntries(Object.entries(env.snapshot).reverse()) as typeof env.snapshot;
    expect(await snapshotHash(reordered)).toBe(h1);

    env.must({ type: 'score.custom', points: 1, reason: 'x', studentIds: [env.byName('Ada').id] });
    const h2 = await snapshotHash(env.snapshot);
    expect(h2).not.toBe(h1);
    expect(h2).toMatch(/^[0-9a-f]{64}$/);
  });
});
