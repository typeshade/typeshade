import { describe, expect, it } from 'bun:test';
import { Builder, f32T, fn, u32, u32T, voidT } from './index.js';

describe('fn() portable declaration', () => {
  it('refuses a portable helper before the body runs', () => {
    let ran = false;
    expect(() =>
      fn(
        'helper',
        {},
        voidT,
        () => {
          ran = true;
        },
        { portable: true },
      ),
    ).toThrow(/SD0110/);
    expect(ran).toBe(false);
  });

  it('mirrors portable onto the handle, which has no attrs spelling to recover it from', () => {
    const kernel = fn('k', {}, voidT, () => undefined, { stage: 'compute', portable: true });
    expect(kernel.portable).toBe(true);
    expect(JSON.stringify(kernel.attrs)).not.toContain('portable');
    expect(fn('plain', {}, voidT, () => undefined, { stage: 'compute' }).portable).toBeUndefined();
  });
});

describe('fn() handle', () => {
  it('keeps its name on an object spread', () => {
    const handle = fn('spread_me', { x: f32T }, f32T, ({ x }) => x);
    expect({ ...handle }.name).toBe('spread_me');
    expect(Object.keys(handle)).toContain('name');
  });

  it('gives a body read-only param nodes', () => {
    let readOnly: boolean | undefined;
    fn('ro', { a: f32T }, voidT, ({ a: _a }) => {
      const check: 'assign' extends keyof typeof _a ? false : true = true;
      readOnly = check;
    });
    expect(readOnly).toBe(true);
  });
});

describe('Builder.forRange step', () => {
  it('gives a numeric step the scalar type of the counter', () => {
    const b = new Builder();
    b.forRange(
      'i',
      u32(0),
      (i) => i.lt(u32(8)),
      () => undefined,
      2,
    );
    expect(b.stmts[0]).toMatchObject({
      update: { expr: { b: { op: 'lit', value: 2, type: u32T } } },
    });
  });
});
