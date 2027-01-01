import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { startDebugSession } from '../../debug/session.js';
import { bothTake } from '../../testing/both-halves.js';

const FS = (body: string) => `"use typeshade"
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = vec3(uv, 0.5)
  const b = vec3(0.5, 0.5, 0.5)
${body}
}
`;
const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

function agree(src: string, uv: [number, number], expected: number[]): void {
  const r = compile(src);
  expect(r.diagnostics).toEqual([]);
  expect(r.eval('fs', [uv]), 'oracle').toEqual(expected);
  expect(compileModuleJs(r.module).fns['fs']!(uv), 'codegen').toEqual(expected);
  const s = startDebugSession(r.module, 'fs', [uv]);
  s.continue();
  expect(s.result, 'stepper').toEqual(expected);
}

describe('bool vectors: what each form lowers to', () => {
  it('a comparison of two vectors is a vector of bools on both targets', () => {
    const r = compile(FS('  const m = a < b\n  return vec4(select(a, b, m), 1.)'));
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('let m = (a < b);');
    expect(r.wgsl).toContain('return vec4<f32>(select(a, b, m), 1.0);');
    expect(r.glsl?.fragment).toContain('bvec3 m = lessThan(a, b);');
    expect(r.glsl?.fragment).toContain('_ret = vec4(mix(a, b, m), 1.0);');
  });

  it('every comparison has its GLSL function; equality takes === and !==', () => {
    const r = compile(
      FS(
        '  const lt = a < b\n  const le = a <= b\n  const gt = a > b\n  const ge = a >= b\n  const eq = a === b\n  const ne = a !== b\n  return vec4(f32(any(lt) && any(le) && any(gt) && any(ge) && any(eq) && any(ne)), 0., 0., 1.)',
      ),
    );
    expect(r.diagnostics).toEqual([]);
    const g = r.glsl!.fragment;
    for (const fn of [
      'lessThan(a, b)',
      'lessThanEqual(a, b)',
      'greaterThan(a, b)',
      'greaterThanEqual(a, b)',
      'equal(a, b)',
      'notEqual(a, b)',
    ]) {
      expect(g).toContain(fn);
    }
    expect(r.wgsl).toContain('let eq = (a == b);');
  });

  it('any, all and ! spell as the builtins and a compare with a vector of falses', () => {
    const r = compile(
      FS('  const m = a < b\n  return vec4(f32(any(m)), f32(all(m)), f32(all(!m)), 1.)'),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain(
      'f32(any(m)), f32(all(m)), f32(all((m == vec3<bool>(false, false, false))))',
    );
    expect(r.glsl?.fragment).toContain(
      'float(any(m)), float(all(m)), float(all(equal(m, bvec3(false, false, false))))',
    );
  });

  it('a vec3b constructor, and a per-component select over integer vectors', () => {
    const r = compile(
      FS(
        '  const m = vec3b(true, false, uv.x > 0.5)\n  const i = select(vec3i(1, 2, 3), vec3i(7, 8, 9), m)\n  return vec4(f32(i.x), f32(i.y), f32(i.z), f32(m.x))',
      ),
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('let m = vec3<bool>(true, false, (uv.x > 0.5));');
    expect(r.wgsl).toContain('let i = select(vec3<i32>(1, 2, 3), vec3<i32>(7, 8, 9), m);');
    expect(r.glsl?.fragment).toContain('bvec3 m = bvec3(true, false, (uv.x > 0.5));');
    expect(r.glsl?.fragment).toContain(
      'ivec3 i = ivec3(((m).x ? (ivec3(7, 8, 9)).x : (ivec3(1, 2, 3)).x)',
    );
  });

  it('a scalar select and a scalar comparison are as they were', () => {
    const r = compile(FS('  return vec4(select(a, b, uv.x < 0.5), 1.)'));
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('select(a, b, (uv.x < 0.5))');
    expect(r.glsl?.fragment).toContain('mix(a, b, bvec3((uv.x < 0.5)))');
  });
});

describe('bool vectors: the three CPU paths agree with the componentwise answer', () => {
  it('select picks per component, any and all reduce, ! flips', () => {
    agree(
      FS('  const m = a < b\n  return vec4(select(a, b, m), 1.)'),
      [0.25, 0.75],
      [0.5, 0.75, 0.5, 1],
    );
    agree(
      FS('  const m = a < b\n  return vec4(f32(any(m)), f32(all(m)), f32(all(!m)), 1.)'),
      [0.25, 0.75],
      [1, 0, 0, 1],
    );
    agree(
      FS(
        '  const e = a === b\n  const ne = a !== b\n  return vec4(f32(all(e)), f32(any(ne)), f32(any(e)), 1.)',
      ),
      [0.25, 0.75],
      [0, 1, 1, 1],
    );
    agree(
      FS('  return vec4(f32(all(a === a)), f32(any(a !== a)), 0., 1.)'),
      [0.25, 0.75],
      [1, 0, 0, 1],
    );
  });

  it('an integer pick and a constructed mask', () => {
    agree(
      FS(
        '  const m = vec3b(true, false, uv.x > 0.5)\n  const i = select(vec3i(1, 2, 3), vec3i(7, 8, 9), m)\n  return vec4(f32(i.x), f32(i.y), f32(i.z), f32(m.x))',
      ),
      [0.25, 0.75],
      [7, 2, 3, 1],
    );
    agree(
      FS(
        '  const m = vec3b(true, false, uv.x > 0.5)\n  const i = select(vec3i(1, 2, 3), vec3i(7, 8, 9), m)\n  return vec4(f32(i.x), f32(i.y), f32(i.z), f32(m.z))',
      ),
      [0.75, 0.25],
      [7, 2, 9, 1],
    );
  });

  it('equality on f32 vectors rounds to f32 first, as the scalar form does', () => {
    agree(
      FS(
        '  const x = vec2(0.1, 0.) + vec2(0.2, 0.)\n  return vec4(f32(all(x === vec2(0.3, 0.))), 0., 0., 1.)',
      ),
      [0, 0],
      [1, 0, 0, 1],
    );
  });
});

describe('bool vectors: what is refused, and what the fix is', () => {
  const only = (src: string) => {
    const errors = errorsOf(src);
    expect(errors, src).toHaveLength(1);
    return errors[0]!;
  };

  it('an ordering on bool vectors, a select whose arms do not match the mask', () => {
    expect(only(FS('  const m = a < b\n  const n = m < m\n  return vec4(1.)'))).toBe(
      `${TS_CODES.TYPE_MISMATCH} "<" has no meaning on vec3b: compare bool vectors with === or !==, or reduce them with any() or all().`,
    );
    expect(only(FS('  const m = uv < vec2(0.5)\n  return vec4(select(a, b, m), 1.)'))).toBe(
      `${TS_CODES.TYPE_MISMATCH} select with a vec2b condition picks per component and needs 2-component arms; got vec3.`,
    );
    expect(only(FS('  return vec4(select(a, b, uv), 1.)'))).toBe(
      `${TS_CODES.TYPE_MISMATCH} select condition must be bool or a vector of bools, got vec2. The order is WGSL's: select(falseValue, trueValue, cond).`,
    );
  });

  it('any and all take a vector of bools or a plain bool, and name xs.some(p) for an array', () => {
    expect(errorsOf(FS('  return vec4(f32(any(uv.x < 0.5)), 0., 0., 1.)'))).toEqual([]);
    expect(only(FS('  return vec4(f32(all(a)), 0., 0., 1.)'))).toBe(
      `${TS_CODES.TYPE_MISMATCH} all(v) takes a bool or a vector of bools, which a comparison of two vectors gives (§27); got vec3.`,
    );
    expect(
      only(FS('  const xs: array<f32, 2> = [1., 2.]\n  return vec4(f32(any(xs)), 0., 0., 1.)')),
    ).toContain('For an array, any(xs, p) was removed: write xs.some(p).');
  });

  it('&& and || stay scalar', () => {
    expect(only(FS('  const m = a < b\n  const n = m && m\n  return vec4(1.)'))).toBe(
      `${TS_CODES.TYPE_MISMATCH} Logical "&&" requires bool operands.`,
    );
  });
});

describe('| and & on bools', () => {
  const forms: readonly (readonly [string, string, string, number])[] = [
    ['!(a | b) of two true', 'const r = !(p | q);', '0.75', 0],
    ['(a | b) === true', 'const r = (p | q) === true;', '0.75', 1],
    ['(a & b) === false', 'const r = (p & q) === false;', '0.25', 1],
    ['a choice on a & b', 'const r = p & q ? true : false;', '0.75', 1],
    ['a stored a | b', 'let r = false; r = p | q;', '0.25', 0],
    ['a chain', 'const r = !((p | q) & (p | true));', '0.75', 0],
  ];
  for (const [title, lines, x, expected] of forms) {
    it(`${title} is a bool on every CPU engine`, () => {
      agree(
        FS(
          `  const p = uv.x > 0.5\n  const q = uv.y > 0.5\n  ${lines}\n  return r ? vec4(1.) : vec4(0.)`,
        ),
        [Number(x), Number(x)],
        [expected, expected, expected, expected],
      );
    });
  }

  it('! and === of a combined mask read bools on every CPU engine', () => {
    const mask = FS(
      '  const m = (a > b) | (a < b)\n  return vec4(select(vec3(0.), vec3(1.), !m), any(m === m) ? 1. : 0.)',
    );
    agree(mask, [0.75, 0.25], [0, 0, 1, 1]);
    const both = FS(
      '  const m = (a >= b) & (a <= b)\n  return vec4(select(vec3(0.), vec3(1.), !m), 1.)',
    );
    agree(both, [0.75, 0.5], [1, 0, 0, 1]);
  });

  it('runs both operands, as WGSL does', () => {
    const source = `"use typeshade";
let n = 0.;
function hit(v: bool): bool { n += 1.; return v; }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const either = hit(uv.x > 0.) | hit(uv.y > 0.);
  const both = hit(uv.x < 0.) & hit(uv.y > 0.);
  return vec4(n, either ? 1. : 0., both ? 1. : 0., 1.);
}
`;
    agree(source, [0.5, 0.5], [4, 1, 0, 1]);
  });

  it('becomes an integer operator on GLSL, which has none on bools', () => {
    const scalar = compile(
      FS(
        '  const p = uv.x > 0.5\n  const r = p | (uv.y > 0.5)\n  return r & p ? vec4(1.) : vec4(0.)',
      ),
    );
    expect(scalar.diagnostics).toEqual([]);
    expect(scalar.glsl?.fragment).toMatch(/\(uint\(.*\) \| uint\(.*\)\) != 0u/);
    expect(scalar.glsl?.fragment).toMatch(/& uint\(.*\)\) != 0u/);
    expect(scalar.wgsl).not.toContain('u32(');
    const vector = compile(FS('  const m = (a > b) | (a < b)\n  return vec4(select(a, b, m), 1.)'));
    expect(vector.diagnostics).toEqual([]);
    expect(vector.glsl?.fragment).toMatch(/bvec3\(\(?uvec3\(.*\) \| uvec3\(/);
    expect(vector.wgsl).toContain('((a > b) | (a < b))');
  });

  const held: readonly (readonly [string, string, string, number])[] = [
    ['a constant', 'const K: bool = F | T;', 'K', 1],
    ['a constant with no type', 'const K = (F | T) & F;', 'K', 0],
    ['a module variable', 'let K: bool = F | T;', 'K', 1],
    ['an element of a list', 'const K: array<bool, 2> = [F & T, F | T];', 'K[1]', 1],
    ['a field of an object', 'interface S { k: bool }\nconst K: S = { k: F | T };', 'K.k', 1],
    ['a static field', 'class C { static readonly K: bool = F | T; z: f32 = 1.; }', 'C.K', 1],
    ['a namespace', 'namespace M { export const K: bool = T & T; }', 'M.K', 1],
    ['a vector', 'const K: vec2b = vec2b(T, F) | vec2b(F, F);', 'K.x', 1],
  ];
  for (const [title, declared, read, expected] of held) {
    it(`becomes an integer operator on GLSL in the initializer of ${title}`, () => {
      const source = `"use typeshade";
const T: bool = true;
const F: bool = false;
${declared}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(${read} ? 1. : 0.); }
`;
      bothTake(source);
      agree(source, [0, 0], [expected, expected, expected, expected]);
      const glsl = compile(source).glsl!.fragment;
      expect(glsl).toMatch(/u(?:int|vec2)\([^|&]*\) [|&] u(?:int|vec2)\(/);
      expect(glsl).not.toMatch(/(?:true|false|\b[FT]\b) [|&] /);
    });
  }
});
