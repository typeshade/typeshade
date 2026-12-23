// Verifies: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

const head = `"use typeshade";
let n: f32 = 0.;
function sq(a: f32): f32 { return a * a; }
function dflt(a: f32, b: f32 = 10.): f32 { return a + b; }
function mb(c: f32): f32 | undefined { return c > 0. ? c : undefined; }
function count(c: f32): f32 | undefined { n = n + 1.; return mb(c); }
function pa(): f32 { n = n * 10. + 1.; return 0.; }
function order(c: f32): f32 | undefined { n = n * 10. + 2.; return mb(c); }
type Op = (a: f32, b?: f32) => f32;
`;

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`${head}${source}`);
  expect(result.wgsl).toBeDefined();
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
}

const fs = (body: string) => `@fragment export function fs(): vec4 { ${body} }`;

describe('an optional value reaches a default parameter (0162, D2a)', () => {
  it('through a parameter of function type, evaluated once', () => {
    agrees(
      `function ap(h: Op, k: f32): f32 { return h(k, count(k)); }
${fs('return vec4(ap(dflt, 1.), ap(dflt, -1.), n, 1.);')}`,
      [2, 9, 2, 1],
    );
  });
  it('through a held choice, evaluated once by the member that runs', () => {
    agrees(
      fs(
        'const h: Op = n > 100. ? sq : dflt; return vec4(h(1., count(1.)), h(1., count(-1.)), n, 1.);',
      ),
      [2, 11, 2, 1],
    );
  });
  it('through a direct call, a method, a constructor and a local function', () => {
    agrees(
      `class K { v: f32; constructor(a: f32, b: f32 = 10.) { this.v = a + b; }
  m(a: f32, b: f32 = 10.): f32 { return a + b; } }
${fs(`const k = new K(0.);
  const g = (a: f32, b: f32 = 10.) => a + b;
  return vec4(dflt(1., mb(1.)), k.m(1., mb(-1.)), new K(1., mb(-1.)).v + g(1., mb(1.)), 1.);`)}`,
      [2, 11, 13, 1],
    );
  });
  it('takes a field, a conditional with an undefined arm and an undefined written', () => {
    agrees(
      `class C { v?: f32; }
function pick(c: f32): f32 { return dflt(1., c > 0. ? c : undefined); }
${fs('const c = new C(); const g: Op = dflt; return vec4(dflt(1., c.v), pick(-1.), g(1., undefined), 1.);')}`,
      [11, 11, 11, 1],
    );
  });
  it('keeps the arguments in the written order', () => {
    agrees(fs('const x = pa() + dflt(1., order(1.)); return vec4(x, n, 0., 1.);'), [2, 12, 0, 1]);
    agrees(fs('return vec4(dflt(pa(), order(1.)), n, 0., 1.);'), [1, 12, 0, 1]);
  });
  it('keeps the refusal where the parameter of the type is required', () => {
    bothRefuse(
      `${head}function ap(h: (a: f32, b: f32) => f32, k: f32): f32 { return h(k, mb(k)); }
${fs('return vec4(ap(dflt, 1.), 0., 0., 1.);')}`,
      'TS8003',
      '"mb(k)" is "f32 | undefined" here, and argument 2 of "h" takes an f32. Test it first, "if (it !== undefined)", or give the absent case a value, "it ?? 0.".',
    );
  });
  const late = (moved: string) =>
    `The default of "b" of "d3" reads a value that a later argument may change, and it would be read before that argument runs: that is not supported yet (change 0162). Take ${moved} in a const first, in the written order.`;
  const state = `function bump(): f32 { n = n + 1.; return n; }
function d3(a: f32, b: f32 = n, c: f32 = 0.): f32 { return a * 100. + b * 10. + c; }`;
  it('refuses a default that would be read ahead of a later argument, with a working edit', () => {
    bothRefuse(
      `${head}${state}
${fs('return vec4(d3(1., mb(-1.), bump()), n, 0., 1.);')}`,
      'TS8099',
      late('"mb(-1.)" and "bump()"'),
    );
    bothRefuse(
      `${head}${state}
${fs('return vec4(d3(1., undefined, bump()), n, 0., 1.);')}`,
      'TS8099',
      late('"bump()"'),
    );
    agrees(
      `${state}
${fs('const v = mb(-1.); const c = bump(); return vec4(d3(1., v, c), n, 0., 1.);')}`,
      [111, 1, 0, 1],
    );
  });
  it('refuses a calling default for a value that is no name, with a working edit', () => {
    const deff = `function next(): f32 { n = n + 1.; return n * 5.; }
function deff(a: f32, b: f32 = next()): f32 { return a + b; }
function ap(h: Op, k: f32): f32`;
    bothRefuse(
      `${head}${deff} { return h(k, mb(k)); }
${fs('return vec4(ap(deff, 1.), n, 0., 1.);')}`,
      'TS8099',
      '"mb(k)" may be undefined, and the default of "b" of "h" calls a function: that is not supported yet (change 0162) for a value that is not a name. Take it in a const first, "const v = mb(k);", and pass "v".',
    );
    agrees(
      `${deff} { const v = mb(k); return h(k, v); }
${fs('return vec4(ap(deff, 1.), ap(deff, -1.), n, 1.);')}`,
      [2, 4, 1, 1],
    );
  });
});
