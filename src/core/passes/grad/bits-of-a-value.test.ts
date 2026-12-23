import { describe, expect, it } from 'bun:test';
import type { ModuleDecl } from '../../ir/nodes.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';
import { grad, type GradOptions } from '../grad.js';

const MODES = ['forward', 'reverse'] as const;
type Mode = (typeof MODES)[number];

const LIBRARY = `interface I { u: u32; k: f32 }
interface D { d: f64; k: f32 }
interface Row { v: array<u32, 2>; n: i32 }
const EXPONENT: u32 = 23;
const FIELD: u32 = 255;
let held: u32 = 0;
declare const cell: storage<array<atomic<u32>>, "read_write">;
function bits(v: f32): u32 { return bitcast<u32>(v); }
function unbits(u: u32): f32 { return bitcast<f32>(u); }
function made(v: f32): I { return { u: bitcast<u32>(v), k: 2. }; }
function keep(v: f32): bool { held = bitcast<u32>(v); return true; }
function put(q: I, v: f32): bool { q.u = bitcast<u32>(v); return true; }
function exponent(v: f32): i32 { return i32((bitcast<u32>(v) >> EXPONENT) & FIELD) - 127; }
function hash(u: u32): u32 { const t = (u ^ (u >> 16)) * 73244475; return t ^ (t >> 15); }
`;

const moduleOf = (body: string): ModuleDecl =>
  bothTake(`"use typeshade";\n${LIBRARY}export function f(x: f32): f32 { ${body} }`).result.module;

function call(m: ModuleDecl, name: string, make = compileModule, ...args: number[]): unknown {
  const cpu = make(m);
  if (m.bindings.some((held) => held.name === 'cell')) cpu.setBinding('cell', [0]);
  return (cpu.fns[name] as (...args: number[]) => unknown)(...args);
}

function derivativeAt(m: ModuleDecl, mode: Mode, x: number, make = compileModule): number {
  const { module, name } = grad(m, 'f', 'x', { mode });
  if (mode === 'forward') return call(module, name, make, x) as number;
  return (call(module, name, make, x, 1) as { x: number }).x;
}

const STEP = 1e-3;
const difference = (m: ModuleDecl, x: number): number =>
  ((call(m, 'f', compileModule, x + STEP) as number) -
    (call(m, 'f', compileModule, x - STEP) as number)) /
  (2 * STEP);

function refusal(m: ModuleDecl, options: GradOptions): string {
  try {
    grad(m, 'f', 'x', options);
  } catch (e) {
    return (e as Error).message.split('\n')[0]!;
  }
  return 'taken';
}

const STORAGE_LOST: Readonly<Record<Mode, readonly [string, string]>> = {
  forward: ['taken', 'reads the bits'],
  reverse: ['cannot put back', 'cannot put back'],
};

const refused = (fn: string, reader = 'bitcast<u32>'): string =>
  `typeshade [SD0118]: grad cannot differentiate this function — "${fn}" reads the bits of a ` +
  `value that depends on the parameter with ${reader}(); grad carries a derivative through f32, ` +
  'float-vector and float-matrix values only, so write that step with f32 ' +
  'arithmetic, or put it in a function of its own and give that function an adjoint in ' +
  'opts.custom of reverse mode';

describe.each(MODES)('grad (%s): the bits of a value that depends on the parameter', (mode) => {
  it.each<[string, string, string?, string?]>([
    ['a bitcast and back', 'return bitcast<f32>(bitcast<u32>(x)) * 2.;'],
    ['a variable', 'let u: u32 = 0; u = bitcast<u32>(x * x); return bitcast<f32>(u);'],
    [
      'a vector',
      'const u = bitcast<vec2u>(vec2(x, x * x)); return bitcast<vec2>(u).y;',
      'f',
      'bitcast<vec2<u32>>',
    ],
    ['a lane', 'const u = vec2u(1, bitcast<u32>(x)); return bitcast<f32>(u.y);'],
    ['a vector of i32', 'const u = vec2i(vec2u(bitcast<u32>(x), 1)); return f32(u.x);'],
    ['an i32', 'const n = i32(bitcast<u32>(x)); return f32(n);'],
    ['a negative i32', 'const n = -i32(bitcast<u32>(x)); return f32(n);'],
    ['the sign changed', 'return bitcast<f32>(bitcast<u32>(x) ^ 0x80000000);'],
    ['the sign masked off', 'return bitcast<f32>(bitcast<u32>(x) & 0x7fffffff);'],
    ['the mantissa', 'return bitcast<f32>((bitcast<u32>(x) & 0x7fffff) | 0x3f800000);'],
    ['a sum', 'return bitcast<f32>(bitcast<u32>(x) + 1);'],
    ['a fast square root', 'return bitcast<f32>((bitcast<u32>(x) >> 1) + 532487669);'],
    ['a fast logarithm', 'return f32(bitcast<u32>(x)) * 0.00000011920929 - 127.;'],
    ['a carry into the high bits', 'return f32((bitcast<u32>(x) + 1) >> 31);'],
    ['a quotient', 'return f32(bitcast<u32>(x) / 3);'],
    ['a variable shift', 'const n = u32(x); return f32(bitcast<u32>(x) >> n);'],
    ['a count of bits', 'return f32(countOneBits(bitcast<u32>(x)));'],
    ['a field of the mantissa', 'return f32(extractBits(bitcast<u32>(x), 20, 8));'],
    ['the larger of two', 'return f32(max(bitcast<u32>(x), 3));'],
    ['a hash of the bits', 'return f32(hash(bitcast<u32>(x)) & 255);'],
    ['a mask that is no constant', 'const n = u32(x); return f32(bitcast<u32>(x) & n);'],
    [
      'the bits of the bits as a number',
      'return f32(bitcast<u32>(bitcast<f32>(bitcast<u32>(x) << 16)) >> 23);',
    ],
    ['a negative number of bits', 'return f32((-i32(bitcast<u32>(x))) >> 31);'],
    ['an atomic', 'atomicStore(cell[0], bitcast<u32>(x)); return f32(atomicLoad(cell[0]));'],
    [
      'an atomic that adds them up',
      'atomicAdd(cell[0], bitcast<u32>(x) & 1); return f32(atomicLoad(cell[0]) >> 8);',
    ],
    [
      'an array of more than 64 objects',
      'let a: array<I, 65> = array<I, 65>(); a[3].u = bitcast<u32>(x); return bitcast<f32>(a[3].u);',
    ],
    [
      'the exponent of a number made from them',
      'return f32(bitcast<u32>(f32(bitcast<u32>(x) & 255)) >> 23);',
    ],
    [
      'the sign of a number made from them',
      'return f32(bitcast<u32>(f32(bitcast<u32>(x) & 1) - 0.5) >> 31);',
    ],
    ['a floor of them', 'return floor(f32(bitcast<u32>(x) & 255));'],
    ['a sign of them', 'return sign(f32(bitcast<u32>(x) & 1));'],
    ['a conversion there and back', 'return f32(u32(f32(bitcast<u32>(x))));'],
    ['a conversion through an f64', 'return f32(u32(f64(bitcast<u32>(x))));'],
    ['a vector converted there and back', 'return f32(vec2u(vec2(f32(bitcast<u32>(x)), 1.)).x);'],
    [
      'the high bits of a vector converted there and back',
      'return f32(vec2u(vec2(f32(bitcast<u32>(x) & 255), 1.)).x >> 23);',
    ],
    ['the smaller of two', 'return f32(min(bitcast<u32>(x) & 0x100, 0x80) & 0x80);'],
    ['a choice', 'const u = x > 0. ? bitcast<u32>(x) : 0; return bitcast<f32>(u);'],
    ['a helper that returns it', 'return unbits(bits(x));', 'bits'],
    ['a field of an object', 'return bitcast<f32>(made(x).u);', 'made'],
    ['an array', 'const a: array<u32, 2> = [0, bitcast<u32>(x)]; return bitcast<f32>(a[1]);'],
    [
      'an array written by index',
      'const a: array<u32, 2> = [0, 0]; for (let i = 0; i < 2; i++) { a[i] = bitcast<u32>(x); } return bitcast<f32>(a[1]);',
    ],
    [
      'an array in an object',
      'const r: Row = { v: [0, 0], n: 1 }; r.v[1] = bitcast<u32>(x); return bitcast<f32>(r.v[1]);',
    ],
    [
      'a later turn of a loop',
      'let u = bitcast<u32>(1.); let y = x; for (let i = 0; i < 3; i++) { y = y * bitcast<f32>(u); u = bitcast<u32>(x); } return y;',
    ],
    [
      'a shift that a later turn repeats',
      'let u: u32 = 0; let y = x; for (let i = 0; i < 9; i++) { y = y + f32(u & 1); u = (u >> 1) + ((bitcast<u32>(x) << 9) & 0x80000000); } return y;',
    ],
    ['a module variable', 'const ok = keep(x); return ok ? bitcast<f32>(held) : 0.;', 'keep'],
    [
      'an object that a helper writes',
      'const q: I = { u: 0, k: 1. }; const ok = put(q, x); return ok ? bitcast<f32>(q.u) : 0.;',
      'put',
    ],
    [
      '16-bit floats',
      'return unpack2x16float(pack2x16float(vec2(1., x))).y;',
      'f',
      'pack2x16float',
    ],
    ['a field through an f64', 'return f32(f64(bitcast<u32>(x)));'],
  ])('%s is refused', (_, body, fn = 'f', reader = 'bitcast<u32>') => {
    const m = moduleOf(body);
    expect(Number.isFinite(call(m, 'f', compileModule, 1.3))).toBe(true);
    expect(refusal(m, { mode })).toBe(refused(fn, reader));
  });

  it.each([
    ['a conversion', 'return f32(i32(x));'],
    ['a conversion beside the value', 'return f32(u32(x)) * x;'],
    ['a vector converted', 'return f32(vec2i(vec2(x, 1.)).x) * x;'],
    ['the sign as a test', 'if ((bitcast<u32>(x) >> 31) == 1) { return -x; } return x * x;'],
    ['the exponent', 'return x * f32(exponent(x));'],
    ['the exponent by a mask', 'return x * bitcast<f32>(bitcast<u32>(x) & 0x7f800000);'],
    ['the exponent by a local', 'const k: u32 = 23; return x * f32(bitcast<u32>(x) >> k);'],
    ['the exponent of a lane', 'return x * f32((bitcast<vec2u>(vec2(x, 1.)) >> vec2u(23)).x);'],
    ['the exponent of an i32', 'return x * f32((i32(bitcast<u32>(x)) >> 23) & 255);'],
    ['a hash of a whole number', 'return x * f32(hash(u32(x)) & 255);'],
    ['a hash of a floor', 'return x * unbits((hash(u32(floor(x))) & 0x7fffff) | 0x3f800000);'],
    [
      'a hash of the bits of a floor',
      'return x * unbits((hash(bitcast<u32>(floor(x))) & 0x7fffff) | 0x3f800000);',
    ],
    ['the exponent, shifted twice', 'return x * f32((bitcast<u32>(x) << 1) >> 24);'],
    ['a power of two', 'return bitcast<f32>((u32(x) + 127) << 23) * x;'],
    ['the other lane', 'const u = bitcast<vec2u>(vec2(x, 3.)); return bitcast<f32>(u.y) * x;'],
    ['a whole number made from them', 'return x * f32(i32(bitcast<f32>(bitcast<u32>(floor(x)))));'],
    [
      'a field beside them in more than 64 objects',
      'let a: array<I, 65> = array<I, 65>(); a[3].u = bitcast<u32>(x); a[3].k = 2.; return x * f32(i32(a[3].k)) * x;',
    ],
    [
      'a field beside an f64 in more than 64 objects',
      'let a: array<D, 70> = array<D, 70>(); a[0].d = f64(x); a[0].k = 2.; return x * a[0].k;',
    ],
    ['bits that are written over', 'let u = bitcast<u32>(x); u = 3; return f32(u) * x;'],
    ['bits of a constant', 'return unbits(1065353216) * x;'],
    ['bits of a whole number', 'return x * unbits(bits(floor(x)));'],
    ['an index', 'const a: array<f32, 3> = [2., 3., 4.]; return a[bitcast<u32>(x) >> 30] * x;'],
    ['a rounding pack', 'return x + unpack4x8unorm(pack4x8unorm(vec4(x * 0.1))).x;'],
  ])('%s is taken', (_, body) => {
    const m = moduleOf(body);
    const want = difference(m, 1.3);
    for (const make of [compileModule, compileModuleJs])
      expect(derivativeAt(m, mode, 1.3, make)).toBeCloseTo(want, 3);
  });
});

it('grad (forward): a field beside the bits is taken', () => {
  const m = moduleOf('return made(x).k * x;');
  expect(derivativeAt(m, 'forward', 1.3)).toBeCloseTo(2, 6);
});

it.each(MODES)('grad (%s): the bits of another parameter go through each operation', (mode) => {
  const { module } = bothTake(
    `"use typeshade";\n${LIBRARY}export function f(x: f32, k: f32): f32 {
  const u = bitcast<u32>(k); const v = bitcast<vec2u>(vec2(k, 1.));
  const a = bitcast<f32>(u ^ 0x80000000) + f32(hash(u) & 255) + unbits(u + 1) + f32(extractBits(v.x, 20, 8));
  const b = unpack2x16float(pack2x16float(vec2(k, 1.))).x + bitcast<f32>(max(u, v.y) & 0xfffff000);
  return x * x * (a + b); }`,
  ).result;
  const { module: made, name } = grad(module, 'f', 'x', { mode });
  const got = call(made, name, compileModule, 1.3, 2.7, 1);
  const factor = (call(module, 'f', compileModule, 1, 2.7) as number) * 2 * 1.3;
  expect((mode === 'forward' ? got : (got as { x: number }).x) as number).toBeCloseTo(factor, 3);
});

describe('grad: the ways that the refusal of the bits names', () => {
  it.each(MODES)('f32 arithmetic in place of the bits, in %s mode', (mode) => {
    const m = moduleOf('return -abs(x) * 2.;');
    expect(derivativeAt(m, mode, 1.3)).toBe(-2);
  });

  it('a function of its own with an adjoint in opts.custom', () => {
    const { module } = bothTake(`"use typeshade";
interface A { v: f32 }
function flipped(v: f32): f32 { return bitcast<f32>(bitcast<u32>(v) ^ 0x80000000); }
export function adjoint(v: f32, dy: f32): A { return { v: -dy }; }
export function f(x: f32): f32 { return flipped(x * x) * 2.; }`).result;
    expect(refusal(module, { mode: 'reverse' })).toBe(refused('flipped'));
    const custom = { flipped: 'adjoint' };
    const { module: made, name } = grad(module, 'f', 'x', { mode: 'reverse', custom });
    expect((call(made, name, compileModule, 1.3, 1) as { x: number }).x).toBeCloseTo(-5.2, 6);
  });
});

describe.each(MODES)('grad (%s): bits in a storage array', (mode) => {
  const RECORDS = `interface M { hash: u32; value: f32 }
declare const recs: storage<array<M>, "read_write">;
declare const t: texture_2d<f32>;
declare const n: texture_2d<u32>;
`;
  const of = (body: string): ModuleDecl =>
    bothTake(`"use typeshade";\n${RECORDS}export function f(x: f32): f32 { ${body} }`).result
      .module;
  const [beside, same] = STORAGE_LOST[mode];

  it('a field beside them does not hold them', () => {
    const m = of('recs[0].hash = bitcast<u32>(x); return x * recs[0].value;');
    expect(refusal(m, { mode })).toContain(beside);
  });

  it('their own field does', () => {
    const m = of('recs[0].hash = bitcast<u32>(x); return bitcast<f32>(recs[0].hash);');
    expect(refusal(m, { mode })).toContain(same);
  });

  it('the length of the array does not depend on them', () => {
    const m = of('recs[0].hash = bitcast<u32>(x); return x * f32(recs.length);');
    expect(refusal(m, { mode })).toContain(beside);
  });

  it('a texel coordinate of whole numbers may read them', () => {
    const m = of('return x * f32(textureLoad(n, vec2i(i32(bitcast<u32>(x) & 1), 0), 0).x);');
    expect(refusal(m, { mode })).toBe('taken');
  });

  it('a texel coordinate may read them', () => {
    const m = of('return x * textureLoad(t, vec2i(i32(bitcast<u32>(x) & 1), 0), 0).x;');
    expect(refusal(m, { mode })).toBe('taken');
  });
});

describe.each(MODES)('grad (%s): a declared function under the name of a builtin', (mode) => {
  const of = (declared: string, body: string): ModuleDecl =>
    bothTake(`"use typeshade";\n${declared}\nexport function f(x: f32): f32 { ${body} }`).result
      .module;

  it.each([
    ['u32', 'function u32(b: u32): u32 { return b >> 23; }', 'x * f32(u32(bitcast<u32>(x)))', 127],
    ['i32', 'function i32(b: u32): i32 { return 5; }', 'x * f32(i32(bitcast<u32>(x)))', 5],
    ['floor', 'function floor(v: f32): f32 { return v * v; }', 'floor(x)', 2.6],
    [
      'pack2x16float',
      'function pack2x16float(v: vec2): u32 { return 3; }',
      'x * f32(pack2x16float(vec2(x, 1.)))',
      3,
    ],
  ])('%s takes the call, and its result does not hold the bits', (_, declared, value, want) => {
    expect(derivativeAt(of(declared, `return ${value};`), mode, 1.3)).toBeCloseTo(want, 5);
  });

  it.each([
    ['u32', 'function u32(b: u32): u32 { return b ^ 1; }', 'f32(u32(bitcast<u32>(x)))', 'f'],
    ['i32', 'function i32(v: f32): u32 { return bitcast<u32>(v); }', 'bitcast<f32>(i32(x))', 'i32'],
    ['floor', 'function floor(v: f32): u32 { return bitcast<u32>(v); }', 'f32(floor(x))', 'floor'],
    ['min', 'function min(a: u32, b: u32): u32 { return a; }', 'f32(min(bitcast<u32>(x), 1))', 'f'],
  ])('%s takes the call, and its result holds the bits', (_, declared, value, reader) => {
    expect(refusal(of(declared, `return ${value};`), { mode })).toBe(refused(reader));
  });
});
