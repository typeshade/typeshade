// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { keysOf, keyTypeT } from '../key-types.js';
import { asType } from './widen.js';

const head = `"use typeshade";
type F = (a: f32) => f32;
type Op = (a: f32, b: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function tw(a: f32): f32 { return a * 2.; }
function ap(f: Op, a: f32, b: f32) { return f(a, b); }
`;

function agrees(body: string, expected: number[], before = '') {
  const { result } = bothTake(`${head}${before}@fragment export function fs(): vec4 { ${body} }`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a held function of fewer parameters where the type passes more (change 0162)', () => {
  it('is held, handed over and chosen', () => {
    const result = agrees(
      'const f: F = sq; const g: Op = f; return vec4(g(3., 4.), ap(f, 3., 4.), 0., 1.);',
      [9, 9, 0, 1],
    );
    expect(result.wgsl).toContain('c0: _fn_f32_f32_');
    agrees(
      'const f: F = sq; const k = 2.; const g: Op = k > 1. ? f : sq; const h: Op = k > 5. ? f : tw; return vec4(g(3., 4.), h(3., 4.), 0., 1.);',
      [9, 6, 0, 1],
    );
  });
  it('is stored in a field and returned', () => {
    agrees(
      'const f: F = sq; const h: H = { g: f }; return vec4(h.g(4., 1.), mk(f)(5., 1.), 0., 1.);',
      [16, 25, 0, 1],
      'interface H { g: Op }\nfunction mk(f: F): Op { return f; }\n',
    );
  });
  it('is written into an element, and stays refused inside an array literal', () => {
    agrees(
      'const f: F = sq; const a: array<Op, 2> = [sq, tw]; a[1] = f; return vec4(a[1](3., 1.), 0., 0., 1.);',
      [9, 0, 0, 1],
    );
    const halves = bothHalves(
      `${head}@fragment export function fs(): vec4 { const f: F = sq; const a: array<Op, 2> = [f, f]; return vec4(a[1](3., 1.)); }`,
    );
    expect(halves.compiler.length).toBeGreaterThan(0);
    expect(halves.editor.length).toBeGreaterThan(0);
  });
  it('reads a variable at the call, and runs a dropped argument once', () => {
    agrees(
      'let k = 1.; const f: F = (a) => a + k; const g: Op = f; k = 50.; return vec4(g(3., 4.), 0., 0., 1.);',
      [53, 0, 0, 1],
    );
    agrees(
      'let k = 2.; const bump = (): f32 => { k += 1.; return k; }; const f: F = sq; const g: Op = f; const r = g(k, bump()); return vec4(r, k, 0., 1.);',
      [4, 3, 0, 1],
    );
  });
  it('takes no parameter at all, and returns nothing', () => {
    agrees(
      'const z: () => f32 = () => 7.; const g: Op = z; return vec4(g(3., 4.), 0., 0., 1.);',
      [7, 0, 0, 1],
    );
    agrees(
      'let n = 0.; const f: (a: f32) => void = (a) => { n += a; }; const g: (a: f32, b: f32) => void = f; g(3., 9.); g(4., 9.); return vec4(n, 0., 0., 1.);',
      [7, 0, 0, 1],
    );
  });
});

it('a member that keeps its index in a wider set has the type of that set', () => {
  const [narrow, wide] = [keyTypeT(['a', 'b']), keyTypeT(['a', 'b', 'c'])];
  const value = asType({ op: 'lit', type: narrow, value: 1 }, wide, {} as never);
  expect(value).toMatchObject({ op: 'lit', value: 1 });
  expect(keysOf(value?.type)).toEqual(['a', 'b', 'c']);
});

const WRITES = `"use typeshade";
interface P { k: f32; }
type Op = (p: P, i: f32) => f32;
function nine(p: P): f32 { p.k = 9.; return p.k; }
function four(p: P): f32 { p.k = 4.; return p.k; }
function read(p: P): f32 { return p.k; }
function ap(p: P, g: Op): f32 { return g(p, 1.); }
`;

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'return']);
const TEXT_BUILTINS = new Set(['vec2', 'vec3', 'vec4', 'location', 'layout', 'float', 'uint']);

function undeclaredCalls(text: string): string[] {
  const declared = new Set(
    [...text.matchAll(/^\s*(?!return\b)\w+\s+(\w+)\s*[({]/gm)].map((m) => m[1]!),
  );
  const called = [...text.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]!);
  return [...new Set(called)].filter(
    (name) => !declared.has(name) && !KEYWORDS.has(name) && !TEXT_BUILTINS.has(name),
  );
}

function gives(body: string, value: number): void {
  const { result } = bothTake(
    `${WRITES}function f(): f32 { const p: P = { k: 1. }; ${body} }
@fragment export function fs(): vec4 { return vec4(f(), 0., 0., 1.); }`,
  );
  for (const run of [compileModule, compileModuleJs]) {
    expect(run(result.module).fns.f!(), run.name).toBe(value);
  }
  expect(undeclaredCalls(result.wgsl!)).toEqual([]);
  expect(undeclaredCalls(result.glsl!.fragment!)).toEqual([]);
}

describe('a held function that takes fewer parameters and writes the object it is given (#3146)', () => {
  it('finds a call of a function that a text does not declare', () => {
    expect(undeclaredCalls('fn a() -> f32 {\n  return b(1.0);\n}')).toEqual(['b']);
  });

  it('is handed over by a second name', () => {
    gives('const h = nine; return ap(p, h) + p.k * 10.;', 99);
  });

  it('is held under the wider type', () => {
    gives('const h = nine; const g: Op = h; return g(p, 1.) + p.k * 10.;', 99);
  });

  it('is one of two that a variable holds', () => {
    gives('let h = nine; if (p.k > 0.) { h = four; } return ap(p, h) + p.k * 10.;', 44);
  });

  it('is held beside one that only reads', () => {
    gives('let h = read; if (p.k > 5.) { h = nine; } return ap(p, h) + p.k * 10.;', 11);
  });

  it('is learned through a chain of names', () => {
    gives('const a = nine; const b = a; const c = b; return ap(p, c) + p.k * 10.;', 99);
  });

  it('is refused in both halves where a call leaves out an argument of the type', () => {
    const halves = bothHalves(
      `${WRITES}export function f(): f32 { const p: P = { k: 1. }; const h = nine; const g: Op = h; return g(p); }`,
    );
    expect(halves.compiler).toEqual(['typeshade TS8019: "g" expects 2 argument(s), got 1.']);
    expect(halves.editor).toHaveLength(1);
  });

  it.each(['const h = read; const g: Op = h;', 'const g: Op = read;'])(
    'names the value the author calls, also where the function only reads: %s',
    (held) => {
      const halves = bothHalves(
        `${WRITES}export function f(): f32 { const p: P = { k: 1. }; ${held} return g(p); }`,
      );
      expect(halves.compiler).toEqual(['typeshade TS8019: "g" expects 2 argument(s), got 1.']);
      expect(halves.editor).toEqual(halves.compiler);
    },
  );
});
