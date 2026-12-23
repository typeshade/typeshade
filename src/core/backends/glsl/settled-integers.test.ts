// Verifies: Rule 11.12
import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { boolT, f32T, u32T } from '../../ir/types.js';
import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { emitGlslFragment, emitGlslModule } from '../glsl.js';
import { bothTake } from '../../../testing/both-halves.js';

const HELPERS = ['_idiv', '_irem', '_udiv', '_urem', '_f2i', '_f2u'];

const FS = (body: string, before = ''): string => `"use typeshade";
class U {
  a: i32
  b: i32
  c: u32
  d: u32
  x: f32
}
declare const u: uniform<U>
${before}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;

function glslOf(src: string): string {
  bothTake(src);
  return (compile(src).glsl as unknown as { fragment: string }).fragment;
}

function expectBare(glsl: string): void {
  for (const helper of HELPERS) expect(glsl).not.toContain(helper);
}

function expectDefined(glsl: string): void {
  for (const helper of HELPERS)
    expect(glsl.includes(`${helper}(`)).toBe(new RegExp(`^u?int ${helper}\\(`, 'm').test(glsl));
}

describe('the GLSL writer keeps the bare operator on operands proved in range (Rule 11.12)', () => {
  const bare: Readonly<Record<string, readonly [body: string, text: string, before?: string]>> = {
    'a divisor that max() holds above zero': [
      '  const n = max(u.d, 1)\n  return vec4(f32(u.c / n + u.c % n))',
      '((u.c / n) + (u.c % n))',
    ],
    'a signed divisor that clamp() holds above zero': [
      '  const n = clamp(u.b, 2, 9)\n  return vec4(f32(u.a / n))',
      '(u.a / n)',
    ],
    'a divisor of a mask plus one': [
      '  return vec4(f32(u.c / (1 + (u.d & 7))))',
      '(u.c / (1u + (u.d & 7u)))',
    ],
    'a masked shift amount': ['  return vec4(f32(u.c >> (u.d & 15)))', '(u.c >> (u.d & 15u))'],
    'a loop counter converted, scaled and divided': [
      `  let s: u32 = 0
  for (let i: u32 = 0; i < 264; i++) { s += u32(f32(i) * 0.5) + u.c / (i + 1) }
  return vec4(f32(s))`,
      'uint((float(i) * 0.5))',
    ],
    'a module const above zero': [
      '  return vec4(f32(u.c / (K + (u.d & 7))))',
      '(u.c / ',
      'const K: u32 = 4',
    ],
    'a choice of two divisors above zero': [
      '  return vec4(f32(u.c / (u.x > 0. ? max(u.d, 2) : 4)))',
      '(u.c / ',
    ],
    'a small float to i32': ['  return vec4(f32(i32(f32(u.c & 7) - 3.)))', 'int((float('],
    'a compound division': [
      '  let q = u.c\n  q /= max(u.d, 1)\n  return vec4(f32(q))',
      'q /= max(u.d, 1u);',
    ],
    'an int remainder of two operands that are not negative': [
      '  return vec4(f32(clamp(u.a, 0, 99) % clamp(u.b, 1, 9)))',
      '(clamp(u.a, 0, 99) % clamp(u.b, 1, 9))',
    ],
  };
  for (const [name, [body, text, before]] of Object.entries(bare))
    it(name, () => {
      const glsl = glslOf(FS(body, before));
      expect(glsl).toContain(text);
      expectBare(glsl);
    });

  const kept: Readonly<Record<string, readonly [body: string, helper: string, before?: string]>> = {
    'a divisor that can be zero': [
      '  const n = min(u.d, 9)\n  return vec4(f32(u.c / n))',
      '_udiv(',
    ],
    'a sum that can wrap to zero': ['  return vec4(f32(u.c / (u.d + 1)))', '_udiv('],
    'a signed divisor that can be -1': ['  return vec4(f32(u.a / clamp(u.b, -3, -1)))', '_idiv('],
    'a remainder of an int that can be negative': [
      '  return vec4(f32(u.a % max(u.b, 1)))',
      '_irem(',
    ],
    'a clamped float whose source can be a NaN': [
      '  return vec4(f32(u32(clamp(uv.x, 0., 9.))))',
      '_f2u(',
    ],
    'a float past the largest u32': ['  return vec4(f32(u32(f32(u.c) * 2.)))', '_f2u('],
    'a negative float to u32': ['  return vec4(f32(u32(f32(u.c & 7) - 3.)))', '_f2u('],
    'a variable written after it was in range': [
      '  let n = max(u.d, 1)\n  if (u.x > 0.) { n = u.c }\n  return vec4(f32(u.c / n))',
      '_udiv(',
    ],
    'a float past the largest i32': ['  return vec4(f32(i32(f32(u.c & 3) * 1e10)))', '_f2i('],
    'a float below the least i32': ['  return vec4(f32(i32(f32(u.c & 3) * -1e10)))', '_f2i('],
    'an abs() that can be the least i32': ['  return vec4(f32(u.a / (abs(u.b) + 1)))', '_idiv('],
    'a clamp() whose bounds can cross': [
      '  return vec4(f32(u.c / clamp(u.d, 5, u.c & 7)))',
      '_udiv(',
    ],
    'a choice of which one side can be zero': [
      '  return vec4(f32(u.c / (u.x > 0. ? u.d & 7 : 4)))',
      '_udiv(',
    ],
    'a counter that counts down to zero': [
      `  let s: i32 = 0
  for (let i: i32 = 5; i > -5; i--) { s += u.a / i }
  return vec4(f32(s))`,
      '_idiv(',
    ],
    'a module const that is zero or less': [
      '  return vec4(f32(u.a % K))',
      '_irem(',
      'const K: i32 = -4',
    ],
    'a counter that the loop body writes': [
      `  let s: u32 = 0
  for (let i: u32 = 1; i < 9; i++) { s += u.c / i; if (s > 5) { i = u.d } }
  return vec4(f32(s))`,
      '_udiv(',
    ],
    'a counter whose bound lets it wrap to zero': [
      `  let s: u32 = 0
  for (let i: u32 = 1; i <= u.d; i++) { s += u.c / i }
  return vec4(f32(s))`,
      '_udiv(',
    ],
    'a name that an inner scope declares again': [
      `  const n = max(u.d, 1)
  let s = u.c / n
  if (u.x > 0.) { const n = u.d + s; s += u.c / n + n }
  return vec4(f32(s))`,
      '_udiv(',
    ],
  };
  for (const [name, [body, helper, before]] of Object.entries(kept))
    it(`keeps the helper: ${name}`, () => {
      const glsl = glslOf(FS(body, before));
      expect(glsl).toContain(helper);
      expectDefined(glsl);
    });

  it('defines every helper it calls where the entry writer rebuilds the body', () => {
    const glsl = glslOf(`"use typeshade";
interface Varyings { color: location<0, vec4>; id: location<1, vec2u> }
@fragment export function fs(v: Varyings): vec4 {
  return v.color * f32(v.id.x / (1 + (v.id.y & 7)) + v.id.x % (1 + (v.id.y & 3)));
}
`);
    expectBare(glsl);
  });

  it('leaves the WGSL as it was', () => {
    const { wgsl } = compile(FS('  return vec4(f32(u.c / max(u.d, 1)))'));
    expect(wgsl).toContain('(u.c / max(u.d, 1u))');
  });

  const quotientOf = (divisor: string): string =>
    FS(`  const k = f32((u.d & 7) + 1)\n  return vec4(f32(u.c / ${divisor}))`);

  it('keeps the helper where a product can be zero in f32, in the written order or grouped', () => {
    for (const product of [
      'k * 1e-24 * 1e-24',
      'k * 1e-23 * 1e-23 * 1e37 * 1e10',
      'k / 1e23 / 1e23 * 1e37 * 1e10',
      '1. / (k * 1e30) * 1e30 * 1e8',
    ])
      expect(glslOf(quotientOf(`u32(ceil(${product}))`))).toContain('_udiv(');
  });

  it('carries the factors of a product through a name', () => {
    const glsl = glslOf(
      FS(`  const k = f32((u.d & 7) + 1) * 1e-23
  const n = k * 1e-23
  return vec4(f32(u.c / u32(ceil(n * 1e37 * 1e10))))`),
    );
    expect(glsl).toContain('_udiv(');
  });

  it('proves nothing from a float of a mediump emit, or of a host that states the precision', () => {
    const { module } = compile(quotientOf('u32(k + 0.5)'));
    expect(emitGlslModule(module!, 'fragment')).not.toContain('_udiv(');
    const mediump = emitGlslModule(module!, 'fragment', { floatPrecision: 'mediump' });
    expect(mediump).toContain('_udiv(');
    expectDefined(mediump);
    expect(emitGlslFragment(module!, 'fragment', { entryPoints: true }).source).toContain('_udiv(');
  });

  const n = (value: number): Expr => ({ op: 'lit', type: u32T, value });
  const local = (name: string): Expr => ({ op: 'varref', type: u32T, name });
  const param = (name: string): Expr => ({ op: 'param', type: u32T, name });
  const quotient = (b: Expr): Expr => ({ op: 'binop', type: u32T, bop: '/', a: param('x'), b });
  const bump: FuncDecl = {
    name: 'bump',
    params: [{ name: 'c', type: u32T, mode: 'inout' }],
    ret: u32T,
    body: [
      { s: 'assign', target: param('c'), expr: n(0) },
      { s: 'return', expr: n(9) },
    ],
  };
  const bumped = (name: string): Expr => ({
    op: 'call',
    type: u32T,
    fn: 'bump',
    args: [local(name)],
  });
  const emitted = (body: readonly Stmt[]): string =>
    emitGlslModule({
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        bump,
        {
          name: 'f',
          params: [
            { name: 'x', type: u32T },
            { name: 'y', type: f32T },
          ],
          ret: u32T,
          body: [...body],
        },
      ],
    });
  const loop = (bound: Expr, cop: '<' | '>' = '<'): Stmt[] => [
    { s: 'var', name: 's', type: u32T, init: n(0) },
    {
      s: 'for',
      init: { s: 'var', name: 'i', type: u32T, init: n(1) },
      cond: { op: 'compare', type: boolT, cop, a: local('i'), b: bound },
      update: { s: 'assignOp', target: local('i'), bop: '+', expr: n(1) },
      body: [{ s: 'assignOp', target: local('s'), bop: '+', expr: quotient(local('i')) }],
    },
    { s: 'return', expr: local('s') },
  ];

  it('reads the counter of a loop in the IR, and gives it up where it cannot bound it', () => {
    expect(emitted(loop(n(999)))).toContain('(x / i)');
    expect(emitted(loop(bumped('i')))).toContain('_udiv(x, i)');
    expect(emitted(loop(n(0), '>'))).toContain('_udiv(x, i)');
  });

  it('gives up a name that a call writes through an inout parameter', () => {
    const name = (then: readonly Stmt[]): string =>
      emitted([
        { s: 'var', name: 'd', type: u32T, init: n(4) },
        ...then,
        { s: 'return', expr: quotient(local('d')) },
      ]);
    expect(name([])).toContain('(x / d)');
    expect(name([{ s: 'call', expr: bumped('d') }])).toContain('_udiv(x, d)');
  });

  it('gives up a function that holds text the compiler does not read', () => {
    expect(
      emitted([
        { s: 'var', name: 'd', type: u32T, init: n(4) },
        { s: 'raw', wgsl: 'd = 0u;', glsl: 'd = 0u;' },
        { s: 'return', expr: quotient(local('d')) },
      ]),
    ).toContain('_udiv(x, d)');
  });
});
