import { describe, expect, it } from 'bun:test';
import type { ModuleDecl } from '../../ir/nodes.js';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';
import { grad, type GradOptions } from '../grad.js';

const MODES = ['forward', 'reverse'] as const;
type Mode = (typeof MODES)[number];

const LIBRARY = `interface I { u: u32; k: f32 }
interface Row { v: array<u32, 2>; n: i32 }
const EXPONENT: u32 = 23;
const FIELD: u32 = 255;
let held: u32 = 0;
declare const cell: storage<array<atomic<u32>>, "read_write">;
declare const rows: storage<array<u32>, "read_write">;
function bits(v: f32): u32 { return bitcast<u32>(v); }
function unbits(u: u32): f32 { return bitcast<f32>(u); }
function made(v: f32): I { return { u: bitcast<u32>(v), k: 2. }; }
function keep(v: f32): bool { held = bitcast<u32>(v); return true; }
function put(q: I, v: f32): bool { q.u = bitcast<u32>(v); return true; }
function exponent(v: f32): i32 { return i32((bitcast<u32>(v) >> EXPONENT) & FIELD) - 127; }
function rowed(v: f32): f32 { rows[0] = bitcast<u32>(v); return 1.; }
function added(v: f32): f32 { const t = atomicAdd(cell[0], bitcast<u32>(v)); return 1.; }
`;

const moduleOf = (body: string): ModuleDecl =>
  bothTake(`"use typeshade";\n${LIBRARY}export function f(x: f32): f32 { ${body} }`).result.module;

const call = (m: ModuleDecl, name: string, make = compileModule, ...args: number[]): unknown =>
  (make(m).fns[name] as (...args: number[]) => unknown)(...args);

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

const refused = (fn: string, reader = 'bitcast<u32>'): string =>
  `typeshade [SD0118]: grad cannot differentiate this function — "${fn}" reads the bits of a ` +
  `value that depends on the parameter with ${reader}(); grad carries a derivative through f32, ` +
  'float-vector and float-matrix values only, so write the operation on those bits with f32 arithmetic';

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
    ['a storage buffer', 'const t = rowed(x); return t * bitcast<f32>(rows[0]);'],
    ['an atomic', 'const t = added(x); return t * f32(atomicLoad(cell[0]));'],
  ])('%s that holds them is refused', (_, body) => {
    expect(refusal(moduleOf(body), { mode })).toContain('[SD0118]');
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
    ['the exponent by extractBits', 'return x * f32(extractBits(bitcast<u32>(x), 23, 8));'],
    ['the exponent, shifted twice', 'return x * f32((bitcast<u32>(x) << 1) >> 24);'],
    ['a power of two', 'return bitcast<f32>((u32(x) + 127) << 23) * x;'],
    ['the other lane', 'const u = bitcast<vec2u>(vec2(x, 3.)); return bitcast<f32>(u.y) * x;'],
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
