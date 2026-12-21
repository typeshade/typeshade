import { describe, it, expect } from 'bun:test';
import { constFold, fixpoint } from './index.js';
import {
  module,
  fn,
  f32,
  f32T,
  i32,
  i32T,
  u32,
  u32T,
  boolT,
  select,
  abs,
  floor,
  fract,
  min,
  clamp,
  sin,
} from '../../ir/index.js';
import { emitModule } from '../../backends/wgsl.js';
import { compileModule } from '../../oracle.js';

// P2 — constant folding of literal CONTROL predicates (the numeric +-*/ folding is
// covered by runtime/.../dsl/optimize.test.ts). A literal compare folds to a bool
// literal, a literal logical chain folds through, and a select with a literal cond
// drops its dead arm — the literals dead-branch.ts then acts on.
describe('optimize — constant folding (control predicates)', () => {
  it('folds a literal comparison: 2.0 > 1.0 -> true', () => {
    const m = module({
      funcs: [
        fn('k', {}, boolT, (_p, b) => {
          b.ret(f32(2).gt(1));
        }),
      ],
    });
    const wgsl = emitModule(constFold(m));
    expect(wgsl).toContain('true');
    expect(wgsl).not.toMatch(/2\.0\s*>\s*1\.0/);
  });

  it('folds a literal logical chain: (1>0) && (1<0) -> false', () => {
    const m = module({
      funcs: [
        fn('k', {}, boolT, (_p, b) => {
          b.ret(f32(1).gt(0).and(f32(1).lt(0)));
        }),
      ],
    });
    expect(emitModule(constFold(m))).toContain('false');
  });

  it('folds select(lit cond): select(2>1, a, b) -> a', () => {
    const m = module({
      funcs: [
        fn('k', { a: f32T, b: f32T }, f32T, ({ a, b }, bd) => {
          bd.ret(select(f32(2).gt(1), a, b));
        }),
      ],
    });
    const wgsl = emitModule(constFold(m));
    expect(wgsl).not.toContain('select');
    expect(wgsl).toMatch(/return a/);
  });

  it('preserves oracle value-equality', () => {
    const m = module({
      funcs: [
        fn('k', { a: f32T, b: f32T }, f32T, ({ a, b }, bd) => {
          bd.ret(select(f32(2).gt(1), a, b));
        }),
      ],
    });
    expect(compileModule(constFold(m)).fns.k(7, 9)).toBe(compileModule(m).fns.k(7, 9)); // 7
  });
});

// ── Integer literal folding, held to gcc 13.3 -O2 ──
//
// The expected values below are not hand-derived: each was read off `gcc -O2` for the
// equivalent C, because folding integers in JavaScript's f64 got all three of these wrong
// and two of them produced text that is not WGSL grammar at all (`3.5u`, `-1u`). The pass
// header records the full diagnosis; this is the executable half.
describe('optimize — integer literal folding matches the target, not JS f64', () => {
  const emitI = (t: typeof i32T | typeof u32T, e: unknown): string => {
    const m = module({ funcs: [fn('k', {}, t, (_p, b) => b.ret(e as never))] });
    return (emitModule(fixpoint(m)).match(/return ([^;]+);/) ?? [])[1] ?? '?';
  };

  // [name, expr, what gcc -O2 prints]
  const CASES: Array<[string, unknown, typeof i32T | typeof u32T, string]> = [
    ['i32 7 / 2 truncates', i32(7).div(i32(2)), i32T, '3'],
    ['i32 -7 / 2 truncates toward zero', i32(-7).div(i32(2)), i32T, '-3'],
    ['u32 7 / 2 truncates', u32(7).div(u32(2)), u32T, '3u'],
    ['i32 INT_MAX + 1 wraps', i32(2147483647).add(i32(1)), i32T, '-2147483648'],
    ['i32 INT_MIN - 1 wraps', i32(-2147483648).sub(i32(1)), i32T, '2147483647'],
    ['i32 100000 * 100000 wraps', i32(100000).mul(i32(100000)), i32T, '1410065408'],
    ['u32 UINT_MAX + 1 wraps to 0', u32(4294967295).add(u32(1)), u32T, '0u'],
    ['u32 0 - 1 is UINT_MAX, not -1', u32(0).sub(u32(1)), u32T, '4294967295u'],
    ['i32 -7 % 2 truncates', i32(-7).mod(i32(2)), i32T, '-1'],
    [
      'bitwise + shift literals fold',
      i32(7)
        .mod(i32(3))
        .bitOr(i32(5).bitAnd(i32(3)))
        .bitOr(i32(1).shl(4)),
      i32T,
      '17',
    ],
  ];
  for (const [name, e, t, want] of CASES) {
    it(`${name} -> ${want}`, () => expect(emitI(t, e)).toBe(want));
  }

  // The float arm must be UNTOUCHED by the integer arm: 7.0 / 2.0 is still 3.5.
  it('leaves float literal division alone (3.5, not 3)', () => {
    const m = module({ funcs: [fn('k', {}, f32T, (_p, b) => b.ret(f32(7).div(f32(2))))] });
    expect(emitModule(fixpoint(m))).toMatch(/return 3\.5;/);
  });

  // The fold leaves a division by zero standing: its value is the question, not the fold's to
  // answer. The emit then writes WGSL's run-time answer, `7`, since Tint refuses `7 / 0` as a
  // constant expression (#368, passes/const-expr.ts).
  it('does not fold a division by a literal zero; the emit writes its run-time answer', () => {
    const m = module({ funcs: [fn('k', {}, i32T, (_p, b) => b.ret(i32(7).div(i32(0))))] });
    expect(fixpoint(m).funcs[0]!.body[0]).toMatchObject({
      s: 'return',
      expr: { op: 'binop', bop: '/' },
    });
    expect(emitModule(fixpoint(m))).toMatch(/return 7;/);
  });
});

// Issue #73 — a builtin with one correct answer folds over scalar literals; a transcendental
// one does not, so the driver's own value is the one the shader carries.
describe('optimize — constant folding (exact builtins over literals)', () => {
  it('folds abs, floor, fract, min and clamp over f32 literals to one literal', () => {
    const m = module({
      funcs: [
        fn('k', {}, f32T, (_p, b) => {
          b.ret(
            abs(f32(-1))
              .add(floor(f32(2.7)))
              .add(fract(f32(2.5)))
              .add(min(f32(3), f32(5)))
              .add(clamp(f32(7), f32(0), f32(1))),
          );
        }),
      ],
    });
    const wgsl = emitModule(constFold(m));
    expect(wgsl).toContain('return 7.5;');
    expect(wgsl).not.toMatch(/abs\(|floor\(|fract\(|min\(|clamp\(/);
    // The oracle agrees, since both go through the same BUILTINS entry.
    expect(compileModule(m).fns.k()).toBe(7.5);
    expect(compileModule(constFold(m)).fns.k()).toBe(7.5);
  });

  it("folds an integer builtin in the type's own arithmetic", () => {
    const m = module({
      funcs: [
        fn('k', {}, i32T, (_p, b) => {
          b.ret(min(i32(3), i32(5)).add(abs(i32(-4))));
        }),
      ],
    });
    expect(emitModule(constFold(m))).toContain('return 7;');
  });

  it('leaves a transcendental call alone, even over literals', () => {
    const m = module({
      funcs: [
        fn('k', {}, f32T, (_p, b) => {
          b.ret(sin(f32(1)));
        }),
      ],
    });
    expect(emitModule(constFold(m))).toContain('sin(1.0)');
  });

  it('leaves an exact builtin alone when an argument is not a literal', () => {
    const m = module({
      funcs: [
        fn('k', { x: f32T }, f32T, (p, b) => {
          b.ret(floor(p.x).add(abs(f32(-1))));
        }),
      ],
    });
    const wgsl = emitModule(constFold(m));
    expect(wgsl).toContain('floor(x)');
    expect(wgsl).not.toContain('abs(');
  });
});

// #845: an unrolled loop leaves `f32(1u)` where its counter was.
describe('optimize — constant folding (integer to f32 conversion)', () => {
  const conv = (value: number, type: typeof u32T | typeof i32T) =>
    ({ op: 'call', fn: 'f32', type: f32T, args: [{ op: 'lit', type, value }] }) as const;
  const ret = (e: unknown) => ({
    consts: [],
    structs: [],
    bindings: [],
    funcs: [{ name: 'k', params: [], ret: f32T, body: [{ s: 'return', expr: e }] }],
  });
  it('folds an integer literal exact in f32 to the f32 literal of the same value', () => {
    for (const [v, ty] of [
      [3, u32T],
      [-7, i32T],
      [2 ** 24, u32T],
    ] as const) {
      const m = ret(conv(v, ty)) as unknown as Parameters<typeof constFold>[0];
      const out = constFold(m);
      expect(out.funcs[0]!.body[0]).toEqual({
        s: 'return',
        expr: { op: 'lit', type: f32T, value: v },
      });
      expect(compileModule(out).fns.k!()).toBe(compileModule(m).fns.k!());
    }
  });
  it('leaves a literal past 2^24, which f32 may round', () => {
    const m = ret(conv(2 ** 24 + 1, u32T)) as unknown as Parameters<typeof constFold>[0];
    expect(constFold(m)).toEqual(m);
  });
});
