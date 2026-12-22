// Verifies: Rule 2.3, Rule 5.2 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../../index.js';
import { compileTsSource } from './source-file.js';
import { compileModule } from '../../core/oracle.js';
import { LIBM } from '../../core/cpu-runtime.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { startDebugSession } from '../../debug/session.js';
import { fp64Lower } from '../../core/passes/fp64-lower.js';
import { splitF64 } from '../../core/fp64/df64-lib.js';
import { F64_SCALAR_TWINS, F64_VEC_TWINS } from '../../core/fp64/twins.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { TS_CODES } from './codes.js';

const errorsOf = (src: string): string[] =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => d.message);

const codedErrorsOf = (src: string): string[] =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const clean = (src: string): ReturnType<typeof compile> => {
  const r = compile(src);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r;
};

const editorSays = (src: string): string[] => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', src);
  return service.getDiagnostics('a.shade.ts').map((d) => `${String(d.code)} ${d.message}`);
};

function bothWays(src: string, args: readonly number[]): { double: number; emulated: number } {
  const m = clean(src).module;
  const double = compileModule(m).fns.k!(...args) as number;
  const lowered = compileModule(fp64Lower(m), { precision: 'f32' }).fns.k!(
    ...args.map((a) => splitF64(a)),
  ) as number[];
  return { double, emulated: lowered[0]! + lowered[1]! };
}

const SCALAR_TWINS: Readonly<Record<string, { call: string; args: number[]; want: number }>> = {
  sqrt: { call: 'sqrt(a)', args: [2], want: Math.sqrt(2) },
  abs: { call: 'abs(a)', args: [-0.75], want: 0.75 },
  floor: { call: 'floor(a)', args: [-2.25], want: -3 },
  fract: { call: 'fract(a)', args: [2.25], want: 0.25 },
  round: { call: 'round(a)', args: [2.5], want: 2 },
  min: { call: 'min(a, b)', args: [0.25, -0.5], want: -0.5 },
  max: { call: 'max(a, b)', args: [0.25, -0.5], want: 0.25 },
  mix: { call: 'mix(a, b, 0.25)', args: [1, 3], want: 1.5 },
  sin: { call: 'sin(a)', args: [0.5], want: LIBM.sinF64(0.5) },
  cos: { call: 'cos(a)', args: [0.5], want: LIBM.cosF64(0.5) },
};

describe('every builtin the fp64 pass has a twin for', () => {
  it('the case table covers the twin table exactly, so a new twin cannot land untested', () => {
    expect(Object.keys(SCALAR_TWINS).sort()).toEqual([...F64_SCALAR_TWINS]);
  });

  it.each(Object.entries(SCALAR_TWINS))(
    'lowers %s from source on an f64 and the CPU matches the double',
    (name, { call, args, want }) => {
      const params = args.map((_, i) => `${'ab'[i]}: f64`).join(', ');
      const { double, emulated } = bothWays(
        `"use typeshade"\nexport function k(${params}): f64 { return ${call} }\n`,
        args,
      );
      expect(double, `${name} on the f64 oracle`).toBe(want);
      expect(Math.abs(emulated - want), `${name} on the lowered f32 oracle`).toBeLessThan(
        Math.max(Math.abs(want), 1) * 1e-6,
      );
    },
  );

  it.each([...F64_VEC_TWINS])('accepts %s on a vec64 from source', (name) => {
    const arity = name === 'min' || name === 'max' || name === 'dot' || name === 'distance' ? 2 : 1;
    const args = ['a', 'b'].slice(0, arity).join(', ');
    const call = name === 'mix' ? 'mix(a, b, 0.25)' : `${name}(${args})`;
    const params =
      name === 'mix'
        ? 'a: vec3f64, b: vec3f64'
        : arity === 2
          ? 'a: vec3f64, b: vec3f64'
          : 'a: vec3f64';
    const ret = name === 'dot' || name === 'length' || name === 'distance' ? 'f64' : 'vec3f64';
    expect(
      errorsOf(`"use typeshade"\nexport function k(${params}): ${ret} { return ${call} }\n`),
      name,
    ).toEqual([]);
  });

  const TIES: readonly (readonly [number, number])[] = [
    [0.5, 0],
    [1.5, 2],
    [2.5, 2],
    [3.5, 4],
    [4.5, 4],
    [-0.5, 0],
    [-1.5, -2],
    [-2.5, -2],
    [12345.5, 12346],
    [12346.5, 12346],
    [2 ** 30 + 0.5, 2 ** 30],
    [2 ** 30 + 1.5, 2 ** 30 + 2],
  ];

  it.each(TIES)('round(%f) breaks the tie to the even integer, as WGSL does', (x, want) => {
    const { double, emulated } = bothWays(
      `"use typeshade"\nexport function k(a: f64): f64 { return round(a) }\n`,
      [x],
    );
    expect(double, 'the f64 oracle').toBe(want);
    expect(emulated, 'the lowered f32 oracle').toBe(want);
    if (Math.round(x) !== want) expect(Math.floor(x + 0.5)).not.toBe(want);
  });

  it('lowers a vec64 reduction and the CPU matches the double', () => {
    const { double, emulated } = bothWays(
      `"use typeshade";
export function k(a: f64, b: f64, c: f64): f64 {
  const v = vec3f64(a, b, c);
  return length(v);
}
`,
      [3, 4, 12],
    );
    expect(double).toBe(13);
    expect(Math.abs(emulated - 13)).toBeLessThan(1e-9);
  });
});

const NO_TWIN = ['ceil', 'trunc', 'sign', 'exp', 'log', 'pow', 'tan', 'step', 'inverseSqrt'];

describe('every builtin it has no twin for', () => {
  it('none of the NO_TWIN names is actually a twin', () => {
    expect(
      NO_TWIN.filter((n) => F64_SCALAR_TWINS.includes(n) || F64_VEC_TWINS.includes(n)),
    ).toEqual([]);
  });

  it.each(NO_TWIN)('refuses %s at the call span with the twin list', (name) => {
    const arity = name === 'pow' || name === 'step' ? 2 : 1;
    const params = ['a: f64', 'b: f64'].slice(0, arity).join(', ');
    const args = ['a', 'b'].slice(0, arity).join(', ');
    const spelled = name === 'pow' ? 'Math.pow' : name;
    const errors = errorsOf(
      `"use typeshade"\nexport function k(${params}): f64 { return ${spelled}(${args}) }\n`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBe(
      `${spelled} has no emulated-double form; got f64. On an f64 the pass lowers ` +
        `abs, cos, floor, fract, max, min, mix, round, sin and sqrt — narrow first, ` +
        `e.g. ${spelled}(f32(x)).`,
    );
  });

  it('names the vec64 list, reductions included, on a vector operand', () => {
    const errors = errorsOf(
      `"use typeshade"\nexport function k(a: vec3f64): vec3f64 { return ceil(a) }\n`,
    );
    expect(errors).toEqual([
      'ceil has no emulated-double form; got vec3f64. On a vector of doubles the pass ' +
        'lowers abs, cos, distance, dot, floor, fract, length, max, min, mix, normalize, ' +
        'round and sin — narrow first, e.g. ceil(vec3(v)).',
    ]);
    expect(
      errorsOf(`"use typeshade"\nexport function k(p: vec3f64): f32 { return f32(p) }\n`),
    ).not.toEqual([]);
    expect(
      errorsOf(`"use typeshade"\nexport function k(p: vec3f64): vec3 { return ceil(vec3(p)) }\n`),
    ).toEqual([]);
  });

  it('refuses an f64 blend factor, which the df64 mix body takes as a plain f32', () => {
    expect(
      errorsOf(
        `"use typeshade"\nexport function k(a: f64, b: f64, t: f64): f64 { return mix(a, b, t) }\n`,
      ),
    ).toEqual(['mix blends emulated doubles by a plain f32 interpolant; got f64. Write f32(t).']);
  });
});

describe('the reductions on a vec64', () => {
  it('types length, distance and dot on a vec64 as f64 and refuses determinant', () => {
    expect(
      errorsOf(`"use typeshade";
export function k(a: vec3f64, b: vec3f64): f64 {
  const l = length(a);
  const d = distance(a, b);
  const p = dot(a, b);
  return l + d + p;
}
`),
    ).toEqual([]);
    expect(
      errorsOf(`"use typeshade"\nexport function k(m: mat4<f64>): f64 { return determinant(m) }\n`),
    ).toEqual([
      'determinant has no emulated-double form; got mat4x4<f64>: the fp64 pass lowers only ' +
        '* and transpose on a matrix of doubles, so declare the matrix mat4 where you need ' +
        'its determinant.',
    ]);
    expect(
      errorsOf(
        `"use typeshade"\nexport function k(m: mat4<f64>): mat4<f64> { return transpose(m) }\n`,
      ),
    ).toEqual([]);
  });
});

const COMPARISONS: readonly (readonly [string, string, (x: number, y: number) => boolean])[] = [
  ['<', 'lt', (x, y) => x < y],
  ['>', 'gt', (x, y) => x > y],
  ['<=', 'le', (x, y) => x <= y],
  ['>=', 'ge', (x, y) => x >= y],
  ['===', 'eq', (x, y) => x === y],
  ['!==', 'ne', (x, y) => x !== y],
];

describe('a comparison of two vec64s', () => {
  it.each(COMPARISONS.map(([op]) => op))(
    'types %s as the bool vector of its width, wherever a mask goes',
    (op) => {
      for (const n of [2, 3, 4]) {
        expect(
          errorsOf(`"use typeshade";
function g(m: vec${n}b): bool { return all(m); }
export function k(a: vec${n}f64, b: vec${n}f64): vec${n}b {
  const c = a ${op} b;
  if (c.x && g(a ${op} b) && any(c)) { return !c; }
  return a ${op} b;
}
`),
          `vec${n}f64 ${op} vec${n}f64`,
        ).toEqual([]);
      }
    },
  );

  it('is refused where a bool goes, in the words a comparison of two vec3s gets', () => {
    const program = (t: string): string =>
      `"use typeshade";\nexport function k(a: ${t}, b: ${t}): f32 {\n  if (a < b) { return 1.; }\n  return 0.;\n}\n`;
    expect(errorsOf(program('vec3f64'))).toEqual(['if condition must be bool, got vec3b.']);
    expect(errorsOf(program('vec3f64'))).toEqual(errorsOf(program('vec3')));
  });

  it('refuses a vec64 beside a scalar, and names the splat that compiles', () => {
    const refusal = (op: string, pair: string, n: number): string =>
      `${TS_CODES.TYPE_MISMATCH} Type mismatch: cannot ${op} ${pair}. A vector of doubles ` +
      `combines with a scalar only through + - * /; splat the scalar with vec${n}f64(f64(x)) ` +
      `to get a vector.`;
    for (const [params, ret, body, want] of [
      ['a: vec3f64, b: f64', 'vec3b', 'return a < b;', refusal('compare', 'vec3f64 and f64', 3)],
      ['a: vec3f64', 'vec3b', 'return a < 0.5;', refusal('compare', 'vec3f64 and f64', 3)],
      ['a: vec3f64, t: f32', 'vec3b', 'return a === t;', refusal('compare', 'vec3f64 and f32', 3)],
      ['a: vec3f64, b: f64', 'vec3b', 'return b >= a;', refusal('compare', 'f64 and vec3f64', 3)],
      ['a: vec2f64, b: f64', 'vec2b', 'return a !== b;', refusal('compare', 'vec2f64 and f64', 2)],
      ['a: vec4f64, b: f64', 'vec4b', 'return a > b;', refusal('compare', 'vec4f64 and f64', 4)],
      [
        'a: vec3f64, b: f64',
        'vec3b',
        'const v: vec3f64 = b; return a < a;',
        refusal('let/const v', 'vec3f64 and f64', 3),
      ],
    ] as const) {
      expect(
        codedErrorsOf(`"use typeshade";\nexport function k(${params}): ${ret} { ${body} }\n`),
        body,
      ).toEqual([want]);
    }
    const r = clean(`"use typeshade";
export function double(a: vec3f64, b: f64): vec3b { return a < vec3f64(f64(b)); }
export function literal(a: vec3f64): vec3b { return a < vec3f64(f64(0.5)); }
export function single(a: vec3f64, t: f32): vec3b { return a === vec3f64(f64(t)); }
export function first(a: vec3f64, b: f64): vec3b { return vec3f64(f64(b)) >= a; }
export function declared(a: vec3f64, b: f64): vec3b { const v: vec3f64 = vec3f64(f64(b)); return a < v; }
`);
    expect(r.wgsl).toBeDefined();
    expect(r.glsl).toBeDefined();
    const a = [0.25, 0.5, 0.75];
    expect(r.eval('double', [a, 0.5])).toEqual([true, false, false]);
    expect(r.eval('literal', [a])).toEqual([true, false, false]);
    expect(r.eval('single', [a, 0.5])).toEqual([false, true, false]);
    expect(r.eval('first', [a, 0.5])).toEqual([true, true, false]);
    expect(r.eval('declared', [a, 0.5])).toEqual([true, false, false]);
  });

  it('still refuses a vec64 beside another width or a vector of f32, whose fix is no splat', () => {
    for (const b of ['vec2f64', 'vec3']) {
      expect(
        codedErrorsOf(
          `"use typeshade";\nexport function k(a: vec3f64, b: ${b}): vec3b { return a < b; }\n`,
        ),
      ).toEqual([
        `${TS_CODES.TYPE_MISMATCH} Type mismatch: cannot compare vec3f64 and ${b}. Types must match.`,
      ]);
    }
    for (const [body, want] of [
      ['const s: f64 = a; return b;', 'cannot let/const s f64 and vec3f64'],
      ['let s = b; s = a; return s;', 'cannot assign vec3f64 to f64'],
    ] as const) {
      expect(
        codedErrorsOf(`"use typeshade";\nexport function k(a: vec3f64, b: f64): f64 { ${body} }\n`),
        body,
      ).toEqual([`${TS_CODES.TYPE_MISMATCH} Type mismatch: ${want}. Types must match.`]);
    }
    expect(
      codedErrorsOf(
        `"use typeshade";\nexport function k(a: vec3f64, b: f64): vec3f64 { return a & b; }\n`,
      ),
    ).toEqual([
      `${TS_CODES.TYPE_MISMATCH} Bitwise "&" needs i32 or u32 operands, got vec3f64. Narrow ` +
        `and convert first, e.g. vec3u(vec3(a)) & vec3u(vec3(b)).`,
    ]);
  });

  it('refuses a select of vec64 arms by a mask with the reason, not a count the arms meet', () => {
    for (const n of [2, 3, 4]) {
      expect(
        codedErrorsOf(`"use typeshade";
export function k(a: vec${n}f64, b: vec${n}f64): vec${n}f64 { return select(a, b, a < b); }
`),
        `vec${n}f64`,
      ).toEqual([
        `${TS_CODES.TYPE_MISMATCH} select with a vec${n}b condition has no emulated-double ` +
          `form; got vec${n}f64 arms. The fp64 pass picks a vector of doubles whole, by one ` +
          `bool — narrow the arms, select(vec${n}(a), vec${n}(b), m), or keep the doubles with ` +
          `min(a, b) or max(a, b) where the pick is a componentwise minimum or maximum.`,
      ]);
    }
    expect(
      codedErrorsOf(`"use typeshade";
export function k(a: vec3f64, b: vec3f64, m: vec2b): vec3f64 { return select(a, b, m); }
`),
    ).toEqual([
      `${TS_CODES.TYPE_MISMATCH} select with a vec2b condition picks per component and ` +
        `needs 2-component arms; got vec3f64.`,
    ]);
  });

  it('names only picks that compile, each the one the refused select meant', () => {
    const r = clean(`"use typeshade";
export function narrowed(a: vec3f64, b: vec3f64): vec3 { return select(vec3(a), vec3(b), a < b); }
export function larger(a: vec3f64, b: vec3f64): vec3f64 { return max(a, b); }
export function smaller(a: vec3f64, b: vec3f64): vec3f64 { return min(a, b); }
export function whole(a: vec3f64, b: vec3f64, c: bool): vec3f64 { return select(a, b, c); }
`);
    expect(r.wgsl).toBeDefined();
    expect(r.glsl).toBeDefined();
    const a = [1, 5, 3];
    const b = [4, 2, 6];
    expect(r.eval('narrowed', [a, b])).toEqual([4, 5, 6]);
    expect(r.eval('larger', [a, b])).toEqual([4, 5, 6]);
    expect(r.eval('smaller', [a, b])).toEqual([1, 2, 3]);
    expect(r.eval('whole', [a, b, true])).toEqual(b);
    expect(r.eval('whole', [a, b, false])).toEqual(a);
  });

  it('answers lane by lane on the double and after lowering, where only the lo word decides', () => {
    const a = [1e8 + Math.fround(0.3), 2, 1e8 + 0.5, -1e8 + 0.25];
    const b = [1e8 + Math.fround(0.4), 1, 1e8 + 0.5, -1e8 - 0.25];
    expect(Math.fround(a[0]!)).toBe(Math.fround(b[0]!));
    expect(Math.fround(a[3]!)).toBe(Math.fround(b[3]!));
    const pack = (v: readonly number[]): { hi: number[]; lo: number[] } => {
      const parts = v.map((x) => splitF64(x));
      return { hi: parts.map((p) => p[0]), lo: parts.map((p) => p[1]) };
    };
    for (const n of [2, 3, 4]) {
      const m = clean(
        `"use typeshade";\n` +
          COMPARISONS.map(
            ([op, name]) =>
              `export function ${name}(a: vec${n}f64, b: vec${n}f64): vec${n}b { return a ${op} b; }\n`,
          ).join(''),
      ).module;
      const double = compileModule(m);
      const codegen = compileModuleJs(m);
      const emulated = compileModule(fp64Lower(m), { precision: 'f32' });
      const [x, y] = [a.slice(0, n), b.slice(0, n)];
      for (const [op, name, js] of COMPARISONS) {
        const want = x.map((xi, i) => js(xi, y[i]!));
        const at = `vec${n}f64 ${op}`;
        expect(double.fns[name]!(x, y), `${at} on the oracle`).toEqual(want);
        expect(codegen.fns[name]!(x, y), `${at} in the codegen`).toEqual(want);
        const stepper = startDebugSession(m, name, [x, y]);
        stepper.continue();
        expect(stepper.result, `${at} in the stepper`).toEqual(want);
        expect(emulated.fns[name]!(pack(x), pack(y)), `${at} lowered`).toEqual(want);
      }
    }
  });

  it('emits one df64 comparator per lane on both targets, and no guard binding', () => {
    const r = clean(`"use typeshade";
class U { a: vec3f64; b: vec3f64; }
declare const u: uniform<U>;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const m = u.a < u.b;
  return vec4(select(vec3(0.), vec3(1.), m), 1.);
}
`);
    expect(r.wgsl).toContain('df64_v3_lt(u.a, u.b)');
    expect(r.wgsl).toContain('fn df64_v3_lt(a: DF64Vec3, b: DF64Vec3) -> vec3<bool>');
    expect(r.glsl?.fragment).toContain('bvec3 m = df64_v3_lt(u.a, u.b);');
    expect(r.glsl?.fragment).toContain('bvec3 df64_v3_lt(DF64Vec3 a, DF64Vec3 b)');
    expect(r.wgsl).not.toContain('_fp64');
    expect(r.glsl?.fragment).not.toContain('_fp64');
  });
});

describe('an f64 beside a literal and beside an f32', () => {
  it('lifts a literal beside an f64 and a declared f64 const', () => {
    expect(
      errorsOf(`"use typeshade";
export function k(s: f64, t: f32): f64 {
  const declared: f64 = 0.1;
  const lifted = s * 2.5;
  const widened = s * t;
  let stepped: f64 = 0.;
  stepped *= 3.;
  return declared + lifted + widened + stepped;
}
`),
    ).toEqual([]);
  });

  it('carries the whole double of a lifted literal, not its f32 rounding', () => {
    const { emulated } = bothWays(
      `"use typeshade"\nexport function k(a: f64): f64 { return a * 0. + 0.1 }\n`,
      [0],
    );
    expect(Math.abs(emulated - 0.1)).toBeLessThan(1e-16);
    expect(Math.abs(Math.fround(0.1) - 0.1)).toBeGreaterThan(1e-9);
  });

  it.each([
    ['-0.1', -0.1],
    ['-(0.1)', -0.1],
    ['1. / 3.', 1 / 3],
    ['Math.PI', Math.PI],
  ] as const)(
    'carries the whole double of f64(%s), the pair a declared f64 carries',
    (arg, want) => {
      const src = `"use typeshade";\nexport function k(): f64 { return f64(${arg}); }\n`;
      const cast = bothWays(src, []);
      const declared = bothWays(
        `"use typeshade";\nexport function k(): f64 { const d: f64 = ${arg}; return d; }\n`,
        [],
      );
      const bound = Math.abs(want) * 2 ** -48;
      expect(cast.double).toBe(want);
      expect(Math.abs(cast.emulated - want)).toBeLessThanOrEqual(bound);
      expect(Math.abs(Math.fround(want) - want)).toBeGreaterThan(bound);
      expect(cast.emulated).toBe(declared.emulated);
      expect(editorSays(src)).toEqual([]);
    },
  );

  it('widens the f32 an explicit f32() made, rather than lifting the literal inside it', () => {
    for (const [arg, written] of [
      ['f32(0.1)', 0.1],
      ['(f32(0.1))', 0.1],
      ['f32(-0.1)', -0.1],
    ] as const) {
      const src = `"use typeshade";\nexport function k(): f64 { return f64(${arg}); }\n`;
      const { double, emulated } = bothWays(src, []);
      expect(double, arg).toBe(Math.fround(written));
      expect(emulated, arg).toBe(Math.fround(written));
      expect(Math.fround(written), arg).not.toBe(written);
      expect(editorSays(src), arg).toEqual([]);
    }
  });

  it('keeps f64() of a negated integer refused, on both halves', () => {
    const src = `"use typeshade";\nexport function k(): f64 { return f64(-i32(3)); }\n`;
    const refusal = 'TS8003 f64() widens an f32, got i32. Cast to f32 first, e.g. f64(f32(x)).';
    expect(codedErrorsOf(src)).toEqual([refusal]);
    expect(editorSays(src)).toEqual([refusal]);
  });

  it('refuses % on an f64 AT THE OPERATOR, not from the backend', () => {
    for (const body of [
      'export function k(a: f64, b: f64): f64 { return a % b }',
      'export function k(a: f64): f64 { return a % 2. }',
      'export function k(a: vec3f64, b: vec3f64): vec3f64 { return a % b }',
    ]) {
      const errors = errorsOf(`"use typeshade"\n${body}\n`);
      expect(errors, body).toHaveLength(1);
      expect(errors[0], body).toMatch(
        /^Cannot % (f64|vec3f64): the emulated double has no remainder/,
      );
    }
    const compound = errorsOf(
      `"use typeshade"\nexport function k(a: f64): f64 { let x: f64 = a; x %= 2.; return x }\n`,
    );
    expect(compound).toHaveLength(1);
    expect(compound[0]).toMatch(/^Cannot %= f64: the emulated double has no remainder/);
  });
});

describe('a vec64 built from an f32', () => {
  const refused = (params: string, ret: string, body: string): string[] =>
    compileTsSource(`"use typeshade";\nexport function k(${params}): ${ret} { return ${body}; }\n`)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => `${d.code} ${d.message}`);

  it('refuses an f32 splat, and names the f64() that compiles', () => {
    expect(refused('', 'vec3f64', 'vec3f64(0.5)')).toEqual([
      'TS8019 vec3f64 splats an f64; got f32. Widen the scalar first: vec3f64(f64(x)).',
    ]);
    const splat = (spelled: string, n: number): string =>
      `TS8019 ${spelled} splats an f64; got f32. Widen the scalar first: vec${n}f64(f64(x)).`;
    for (const [params, ret, body, want] of [
      ['t: f32', 'vec3f64', 'vec3f64(t)', splat('vec3f64', 3)],
      ['', 'vec3f64', 'vec3f64(-0.5)', splat('vec3f64', 3)],
      ['', 'vec3f64', 'vec3f64(Math.PI)', splat('vec3f64', 3)],
      ['', 'vec3f64', 'vec3f64(1. / 3.)', splat('vec3f64', 3)],
      ['p: vec3', 'vec3f64', 'vec3f64(p.y)', splat('vec3f64', 3)],
      ['', 'vec2f64', 'vec2f64(0.5)', splat('vec2f64', 2)],
      ['t: f32', 'vec4f64', 'vec4f64(t)', splat('vec4f64', 4)],
      ['', 'vec3f64', 'vec3<f64>(0.5)', splat('vec3<f64>', 3)],
    ] as const) {
      expect(refused(params, ret, body), body).toEqual([want]);
    }
  });

  it('refuses f32 components, and names f64() of each', () => {
    expect(refused('', 'vec3f64', 'vec3f64(0.5, 0.5, 0.5)')).toEqual([
      'TS8003 vec3f64 takes f64 components; got f32. Widen each f32 component first, e.g. ' +
        'vec3f64(f64(x), f64(y), f64(z)).',
    ]);
    const compose = (spelled: string, lanes: string): string =>
      `TS8003 ${spelled} takes f64 components; got f32. Widen each f32 component first, e.g. ` +
      `vec${lanes.length}f64(${[...lanes].map((c) => `f64(${c})`).join(', ')}).`;
    for (const [params, ret, body, want] of [
      ['t: f32', 'vec3f64', 'vec3f64(t, t, t)', compose('vec3f64', 'xyz')],
      ['s: f64, t: f32', 'vec3f64', 'vec3f64(s, t, s)', compose('vec3f64', 'xyz')],
      ['v: vec2f64', 'vec3f64', 'vec3f64(v, 0.5)', compose('vec3f64', 'xyz')],
      ['v: vec2f64, t: f32', 'vec3f64', 'vec3f64(t, v)', compose('vec3f64', 'xyz')],
      ['s: f64', 'vec2f64', 'vec2f64(s, 0.5)', compose('vec2f64', 'xy')],
      ['', 'vec4f64', 'vec4f64(1., 2., 3., 4.)', compose('vec4f64', 'xyzw')],
      ['', 'vec3f64', 'vec3<f64>(0.5, 0.5, 0.5)', compose('vec3<f64>', 'xyz')],
    ] as const) {
      expect(refused(params, ret, body), body).toEqual([want]);
    }
  });

  it('keeps the plain sentences where f64() is not the fix', () => {
    const count = 'TS8019 Vector constructor component count mismatch.';
    const element = (elem: string): string =>
      `TS8003 Vector constructor element type mismatch: expected ${elem}.`;
    for (const [params, ret, body, want] of [
      ['i: i32', 'vec3f64', 'vec3f64(i)', count],
      ['b: bool', 'vec3f64', 'vec3f64(b)', count],
      ['v: vec2f64', 'vec3f64', 'vec3f64(v)', count],
      ['', 'vec3f64', 'vec3f64(0.5, 0.5)', count],
      ['i: i32', 'vec3f64', 'vec3f64(i, i, i)', element('f64')],
      ['i: i32', 'vec3f64', 'vec3f64(i, 0.5, 0.5)', element('f64')],
      ['v: vec3', 'vec3f64', 'vec3f64(v)', element('f64')],
      ['v: vec2', 'vec3f64', 'vec3f64(v, 0.5)', element('f64')],
      ['t: f32', 'vec3u', 'vec3u(t)', count],
      ['t: f32', 'vec3i', 'vec3i(t, t, t)', element('i32')],
    ] as const) {
      expect(refused(params, ret, body), body).toEqual([want]);
    }
  });

  it('compiles each spelling it names, on both targets and the oracle', () => {
    const r = clean(`"use typeshade";
export function literal(): vec3f64 { return vec3f64(f64(0.5)); }
export function single(t: f32): vec3f64 { return vec3f64(f64(t)); }
export function each(t: f32, s: f64): vec3f64 { return vec3f64(f64(0.25), f64(t), f64(s)); }
export function beside(v: vec2f64, t: f32): vec3f64 { return vec3f64(v, f64(t)); }
export function narrow(t: f32): vec2f64 { return vec2f64(f64(t)); }
export function wide(): vec4f64 { return vec4f64(f64(1.), f64(2.), f64(3.), f64(4.)); }
export function written(): vec3f64 { return vec3<f64>(f64(0.5)); }
`);
    expect(r.wgsl).toBeDefined();
    expect(r.glsl).toBeDefined();
    expect(r.eval('literal', [])).toEqual([0.5, 0.5, 0.5]);
    expect(r.eval('single', [0.75])).toEqual([0.75, 0.75, 0.75]);
    expect(r.eval('each', [0.5, 0.75])).toEqual([0.25, 0.5, 0.75]);
    expect(r.eval('beside', [[0.25, 0.5], 0.75])).toEqual([0.25, 0.5, 0.75]);
    expect(r.eval('narrow', [0.75])).toEqual([0.75, 0.75]);
    expect(r.eval('wide', [])).toEqual([1, 2, 3, 4]);
    expect(r.eval('written', [])).toEqual([0.5, 0.5, 0.5]);
  });

  it('carries the whole double of the literal it widens, not its f32 rounding', () => {
    const { double, emulated } = bothWays(
      `"use typeshade"\nexport function k(a: f64): f64 { const v = vec3f64(f64(0.1)); return v.y + a; }\n`,
      [0],
    );
    expect(double).toBe(0.1);
    expect(Math.abs(emulated - 0.1)).toBeLessThan(1e-16);
    expect(Math.abs(Math.fround(0.1) - 0.1)).toBeGreaterThan(1e-9);
  });
});

describe('the components of a vec64', () => {
  it('swizzles and indexes a vec64', () => {
    expect(
      errorsOf(`"use typeshade";
export function k(a: vec3f64): f64 {
  const x = a.x;
  const one = a[1];
  const pair = a.xy;
  const narrowed: vec3 = vec3(a);
  return x + one + pair.y + f64(narrowed.z);
}
`),
    ).toEqual([]);
  });

  it('reads the lane the pass reads, so the CPU agrees with the double', () => {
    const { double, emulated } = bothWays(
      `"use typeshade";
export function k(a: f64, b: f64, c: f64): f64 {
  const v = vec3f64(a, b, c);
  return v.x * 100. + v[1] * 10. + v.z;
}
`,
      [1, 2, 3],
    );
    expect(double).toBe(123);
    expect(emulated).toBe(123);
  });

  it('refuses a dynamic lane, which is a swizzle by a value neither target spells', () => {
    expect(
      errorsOf(`"use typeshade"\nexport function k(a: vec3f64, i: i32): f64 { return a[i] }\n`),
    ).toEqual([
      'A vec3f64 is indexed by a constant lane, since an emulated double is a pair of ' +
        'hi/lo planes and a lane of it is a swizzle of both; write v.x, v.y or a whole-number ' +
        'index.',
    ]);
  });

  it('refuses a lane past the end', () => {
    expect(
      errorsOf(`"use typeshade"\nexport function k(a: vec2f64): f64 { return a[2] }\n`),
    ).toEqual(['Index 2 is out of range for length 2.']);
  });
});

describe('an f64 where the target takes an f32', () => {
  const TEXTURE = `"use typeshade";
declare const t: texture_2d<f32>;
declare const s: sampler;
class C { @location(0) color: vec4; }
`;

  it('refuses an f64 in every f32 slot naming the argument to narrow', () => {
    expect(
      errorsOf(`${TEXTURE}@fragment export function fs(uv: location<0, vec2>): C {
  const l: f64 = 0.5
  return { color: textureSampleLevel(t, s, uv, l) }
}
`),
    ).toEqual(['textureSampleLevel level must be an f32; got f64. Write f32(l).']);

    expect(
      errorsOf(`${TEXTURE}@fragment export function fs(uv: location<0, vec2>): C {
  const b: f64 = 0.5
  return { color: textureSampleBias(t, s, uv, b) }
}
`),
    ).toEqual(['textureSampleBias bias must be an f32; got f64. Write f32(b).']);

    expect(
      errorsOf(`"use typeshade";
declare const shadow: texture_depth_2d;
declare const cmp: sampler_comparison;
interface C { color: location<0, vec4>; }
@fragment export function fs(uv: location<0, vec2>): C {
  const d: f64 = 0.5;
  return { color: vec4(textureSampleCompare(shadow, cmp, uv, d)) };
}
`),
    ).toEqual(['textureSampleCompare depth_ref must be an f32; got f64. Write f32(d).']);
  });

  it('already refused the coordinate and the atomic value, and still does', () => {
    expect(
      errorsOf(`${TEXTURE}@fragment export function fs(uv: location<0, vec2>): C {
  const c = vec2f64(f64(uv.x), f64(uv.y))
  return { color: textureSample(t, s, c) }
}
`),
    ).toEqual(['textureSample on a texture_2d<f32> takes an f32 coordinate; got vec2f64.']);
  });
});

describe('an f64 across an entry signature', () => {
  it('refuses an interpolated f64 and names an ordinary remedy', () => {
    expect(
      errorsOf(`"use typeshade";
class C { @location(0) color: vec4; }
@fragment
export function fs(@location(0) p: f64): C { return { color: vec4(f32(p), 0., 0., 1.) }; }
`),
    ).toEqual([
      'Parameter "p" carries f64: an emulated double is a pair of f32 words, and a @location ' +
        'varying interpolates each word on its own, which is not the interpolation of the ' +
        'double. Narrow it with f32(x), or compute the double in the stage that needs it — ' +
        'a uniform or storage binding carries an f64 and every stage can read one.',
    ]);
  });

  it('refuses an f64 @location field of an IO struct', () => {
    expect(
      errorsOf(`"use typeshade";
class VsOut {
  @builtin("position") pos: vec4;
  @location(0) w: f64;
}
@vertex
export function vs(@builtin("vertex_index") i: u32): VsOut {
  return { pos: vec4(f32(i), 0., 0., 1.), w: f64(1.) };
}
`)[0],
    ).toContain('a uniform or storage binding carries an f64');
  });

  it('keeps a SCALAR f64 vertex attribute, whose pair fits the one slot it has', () => {
    expect(
      errorsOf(`"use typeshade";
interface V { pos: builtin<"position">; }
@vertex export function vs(p: location<0, f64>): V { return { pos: vec4(f32(p), 0., 0., 1.) }; }
`),
    ).toEqual([]);
  });
});

describe('f64 surface', () => {
  it('accepts f64 and vec3<f64>', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function add(a: vec3<f64>, b: vec3d): vec3<f64> {
        return a;
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });

  it('accepts mat4<f64> * vec4<f64>', () => {
    const r = compileTsSource(`
      "use typeshade";
      export function xform(m: mat4<f64>, p: vec4<f64>): vec4<f64> {
        return m * p;
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  });
});
