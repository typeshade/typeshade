import { describe, it, expect } from 'bun:test';
import {
  fn,
  module,
  f64,
  f64T,
  f32,
  f32T,
  vec2f64,
  vec3,
  vec3f64,
  vec3f64T,
  vec2f64T,
  typeKey,
  dot,
  length,
  distance,
  normalize,
  abs,
  min,
  max,
  mix,
  fract,
  floor,
  toF32,
} from '../ir/index.js';
import { uniformStruct } from '../sot.js';
import { fp64Lower } from '../passes/fp64-lower.js';
import { emitModule } from '../backends/wgsl.js';
import { wgslLayout } from '../reflect.js';
import { callsIn } from '../testing/f64-forms/library.js';
import { emulatedRun } from '../testing/f64-forms/parity.js';
import { FP64_GUARD_NAME } from './df64-lib.js';

// ── Authoring surface ──

describe('vec64 authoring surface', () => {
  it('constructors, keys, components, swizzles', () => {
    const v = vec3f64(1e8 + 0.5, 2, 3);
    expect(typeKey(v.type)).toBe('vec3<f64>');
    expect(typeKey(v.x.type)).toBe('f64');
    expect(typeKey(v.xy.type)).toBe('vec2<f64>');
    expect(typeKey(v.zyx.type)).toBe('vec3<f64>');
  });

  it('componentwise ops and broadcasts type as vec64; dot/length are f64', () => {
    const a = vec3f64(1, 2, 3);
    const b = vec3f64(4, 5, 6);
    expect(typeKey(a.add(b).type)).toBe('vec3<f64>');
    expect(typeKey(a.mul(f64(2)).type)).toBe('vec3<f64>');
    expect(typeKey(a.mul(f32(2)).type)).toBe('vec3<f64>');
    expect(typeKey(a.mul(2).type)).toBe('vec3<f64>');
    expect(typeKey(a.neg().type)).toBe('vec3<f64>');
    expect(typeKey(dot(a, b).type)).toBe('f64');
    expect(typeKey(length(a).type)).toBe('f64');
    expect(typeKey(distance(a, b).type)).toBe('f64');
  });

  it('mixed widths / ints reject at author time', () => {
    expect(() => vec3f64(1, 2, 3).add(vec2f64(1, 2) as never)).toThrow(/SD0002/);
    expect(() => vec3f64(1, 2, 3).mod(vec3(1, 2, 3) as never)).toThrow(/SD0004/);
  });
});

// ── Lowering shapes ──

describe('vec64 lowering', () => {
  it('binops lower to df64_vN_*; the DF64VecN struct + guard are injected', () => {
    const k = fn('k', { a: vec3f64T, b: vec3f64T }, (p) => p.a.add(p.b).mul(p.a));
    const lowered = fp64Lower(module({ funcs: [k] }));
    const names = lowered.funcs.map((f) => f.name);
    expect(names).toContain('df64_v3_add');
    expect(names).toContain('df64_v3_mul');
    expect(names).toContain('df64_v3_twoSum');
    expect(lowered.structs.some((s) => s.name === 'DF64Vec3')).toBe(true);
    expect(lowered.bindings.some((b) => b.name === FP64_GUARD_NAME)).toBe(true);
    const wgsl = emitModule(module({ funcs: [k] }));
    expect(wgsl).toContain('fn k(a: DF64Vec3, b: DF64Vec3) -> DF64Vec3');
    expect(wgsl).toContain('df64_v3_mul(df64_v3_add(a, b, _fp64_g), a, _fp64_g)');
  });

  it('components/swizzles reassemble from the hi/lo planes', () => {
    const k = fn('k', { a: vec3f64T }, (p) => toF32(p.a.x));
    const wgsl = emitModule(module({ funcs: [k] }));
    expect(wgsl).toContain('df64_narrow(vec2<f32>(a.hi.x, a.lo.x))');
  });

  it('dot calls the dot helper of its width', () => {
    const k = fn('k', { a: vec2f64T, b: vec2f64T }, (p) => toF32(dot(p.a, p.b)));
    const lowered = fp64Lower(module({ funcs: [k] }));
    expect(callsIn(lowered.funcs[0]!)).toContain('df64_v2_dot');
  });

  it('a vec64 uniform field maps to the DF64VecN struct field', () => {
    const U = uniformStruct('P', { group: 0, binding: 0, as: 'p' }, { origin: vec3f64T });
    const k = fn('k', { s: f64T }, (p) => U.field.origin.mul(p.s));
    const wgsl = emitModule(module({ funcs: [k], uses: [U] }));
    expect(wgsl).toContain('origin: DF64Vec3,');
  });

  it('componentwise builtins call df64_vN_*, and only used helpers are declared', () => {
    const k = fn('k', { a: vec3f64T, b: vec3f64T }, (p) =>
      normalize(abs(p.a).add(min(p.a, max(p.a, p.b)))),
    );
    const lowered = fp64Lower(module({ funcs: [k] }));
    const [entry, ...helpers] = lowered.funcs;
    for (const name of ['abs', 'min', 'max', 'normalize'])
      expect(callsIn(entry!)).toContain(`df64_v3_${name}`);
    const reached = new Set(callsIn(entry!));
    for (const helper of [...helpers].reverse())
      if (reached.has(helper.name)) callsIn(helper).forEach((c) => reached.add(c));
    expect(helpers.map((h) => h.name).filter((n) => !reached.has(n))).toEqual([]);
  });

  it('an f64 vector attribute of a vertex stage is refused (SD0041)', () => {
    const attr = fn('vs', { pos: { type: vec3f64T, attr: '@location(0)', location: 0 } }, (p) =>
      toF32(length(p.pos)),
    );
    expect(() =>
      fp64Lower(module({ funcs: [{ ...attr.decl, stage: 'vertex' as const }] })),
    ).toThrow(/SD0041/);
  });

  it('typeLayout: vec64 matches its lowered struct layout under both layouts', () => {
    const L140 = wgslLayout({ name: 'S', fields: [{ name: 'o', type: vec3f64T }] }, 'std140');
    expect(L140.fields[0]).toMatchObject({ size: 32, align: 16 });
    const L430 = wgslLayout({ name: 'S', fields: [{ name: 'o', type: vec2f64T }] }, 'std430');
    expect(L430.fields[0]).toMatchObject({ size: 16, align: 8 });
  });
});

const source = module({
  funcs: [
    fn('v_add', { a: vec3f64T, b: vec3f64T }, (p) => p.a.add(p.b)),
    fn('v_mul', { a: vec3f64T, b: vec3f64T }, (p) => p.a.mul(p.b)),
    fn('v_dot', { a: vec3f64T, b: vec3f64T }, (p) => dot(p.a, p.b)),
    fn('v_len', { a: vec3f64T }, (p) => length(p.a)),
    fn('v_abs', { a: vec3f64T }, (p) => abs(p.a)),
    fn('v_min', { a: vec3f64T, b: vec3f64T }, (p) => min(p.a, p.b)),
    fn('v_mix', { a: vec3f64T, b: vec3f64T, t: f32T }, (p) => mix(p.a, p.b, p.t)),
    fn('v_fract', { a: vec3f64T }, (p) => fract(p.a)),
    fn('v_floor', { a: vec3f64T }, (p) => floor(p.a)),
    fn('v_norm', { a: vec3f64T }, (p) => normalize(p.a)),
  ],
});

describe.each(['float', 'integer'] as const)('vec64 known answers, %s flavour', (flavor) => {
  const run = emulatedRun(source, flavor);

  it('componentwise add recovers per-lane cancellations f32 loses', () => {
    const a: [number, number, number] = [2 ** 20 + 2 ** -20, 1e8 + 0.5, 1];
    const b: [number, number, number] = [-(2 ** 20), -1e8, 1];
    expect(run('v_add', a, b)).toEqual([2 ** -20, 0.5, 2]);
  });

  it('componentwise mul carries cross terms f32 drops', () => {
    const x = 1 + 2 ** -30;
    const [first] = run('v_mul', [x, 2, 3], [x, 2, 3]);
    expect(Math.abs(first! - x * x)).toBeLessThan(2 ** -45);
    expect(Math.fround(Math.fround(x) * Math.fround(x))).toBe(1); // f32 loses it
  });

  it('dot accumulates in extended precision (catastrophic-cancellation vector)', () => {
    // a·b = 1e8·1 + 1·(−1e8) + 0.5·1 = 0.5 — f32 dot loses the tail entirely.
    const a: [number, number, number] = [1e8, 1, 0.5];
    const b: [number, number, number] = [1, -1e8, 1];
    expect(run('v_dot', a, b)).toEqual([0.5]);
  });

  it('length matches the exact hypot past f32 precision', () => {
    const a: [number, number, number] = [3e7, 4e7, 0.25];
    const exact = Math.hypot(...a);
    const got = run('v_len', a)[0]!;
    expect(Math.abs(got - exact)).toBeLessThan(exact * 2 ** -40);
  });

  it('abs preserves the lo word f32 loses', () => {
    const x = 1e8 + 0.5; // splits exactly: (1e8, 0.5)
    expect(run('v_abs', [-x, 2 ** -30, -2])).toEqual([x, 2 ** -30, 2]);
    expect(Math.fround(Math.abs(Math.fround(-x)))).toBe(1e8); // f32 loses the 0.5
  });

  it('min breaks per-lane ties through the lo word (invisible to f32)', () => {
    const lo3 = Math.fround(0.3);
    const lo4 = Math.fround(0.4);
    // lane 0: hi ties at 1e8, lo decides; lane 1: plain; lane 2: negatives.
    const a: [number, number, number] = [1e8 + lo3, 1, -6];
    const b: [number, number, number] = [1e8 + lo4, 2, -5];
    expect(run('v_min', a, b)).toEqual([1e8 + lo3, 1, -6]);
    expect(Math.fround(1e8 + lo3)).toBe(Math.fround(1e8 + lo4)); // f32 cannot order them
  });

  it('mix lands on midpoints f32 collapses', () => {
    const b = 1e8 + 0.5;
    const [first, second] = run('v_mix', [0, 0, 0], [b, 2, 4], 0.5);
    expect(first).toBe(5e7 + 0.25);
    expect(second).toBe(1);
    expect(Math.fround(Math.fround(b) * 0.5)).toBe(5e7); // f32 drops the 0.25
  });

  it('floor/fract recover the sub-integer part at 1e8 (f32 renders it 0)', () => {
    const frac = Math.fround(0.7);
    const a: [number, number, number] = [1e8 + frac, -1.5, 2];
    expect(run('v_floor', a).slice(0, 2)).toEqual([1e8, -2]);
    expect(run('v_fract', a).slice(0, 2)).toEqual([frac, 0.5]);
    expect(Math.fround(Math.fround(1e8 + frac) - Math.floor(Math.fround(1e8 + frac)))).toBe(0);
  });

  it('normalize holds unit length to df64 precision (f32 sits ~2^-23)', () => {
    const a: [number, number, number] = [3e7, 4e7, 0.25];
    const exact = Math.hypot(...a);
    const lanes = run('v_norm', a);
    let sq = 0;
    for (let i = 0; i < 3; i++) {
      const lane = lanes[i]!;
      expect(Math.abs(lane - a[i]! / exact)).toBeLessThanOrEqual(
        Math.abs(a[i]! / exact) * 2 ** -40,
      );
      sq += lane * lane;
    }
    expect(Math.abs(Math.sqrt(sq) - 1)).toBeLessThan(2 ** -40);
  });
});
