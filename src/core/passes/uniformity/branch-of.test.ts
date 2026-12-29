import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { f32T } from '../../ir/types.js';
import { compileModule } from '../../oracle.js';
import { uniformityViolations } from '../uniformity.js';

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });

const HEAD = `"use typeshade";
declare const k: uniform<f32>;
declare const t: texture_2d<f32>;
declare const s: sampler;
`;

const fragment = (body: string, helpers = ''): string =>
  `${HEAD}${helpers}@fragment export function fs(q: location<0, vec2>): vec4 { ${body} }`;

const compute = (body: string, helpers = ''): string => `"use typeshade";
declare const o: storage<array<f32>, "read_write">;
declare const k: uniform<f32>;
${helpers}@compute([4]) export function main(id: builtin<"local_invocation_id">): void { ${body} }`;

const union = (cond: string): string =>
  `let u: f32 | vec2 = q.x; if (${cond}) { u = q; } const d = dpdx(u);
  return vec4(typeof d === "number" ? d : d.x);`;

const held = (then: string, cond: string): string =>
  `let f: (x: f32) => f32 = (x: f32): f32 => x * 2.; if (${cond}) { f = (x: f32): f32 => ${then}; }`;

const wgslOf = (source: string): string => bothTake(source).result.wgsl!;

const beforeSwitch = (wgsl: string, call: string): boolean => {
  const entry = wgsl.slice(wgsl.indexOf('@fragment'));
  return entry.indexOf(call) >= 0 && entry.indexOf(call) < entry.indexOf('switch ');
};

describe('a derivative in a case that a union tag or a held function chooses (Rule 8.5)', () => {
  it('computes the derivative of each member ahead of the switch', () => {
    const wgsl = wgslOf(fragment(union('q.x > 0.')));
    expect(beforeSwitch(wgsl, 'dpdx(u.m0)')).toBe(true);
    expect(beforeSwitch(wgsl, 'dpdx(u.m1)')).toBe(true);
  });

  it('computes the derivative of a held function ahead of the switch', () => {
    const wgsl = wgslOf(fragment(`${held('dpdx(x)', 'q.x > 0.')} return vec4(f(q.y));`));
    expect(beforeSwitch(wgsl, 'dpdx(')).toBe(true);
  });

  it('reads the function inside a called function', () => {
    const helper = `function g(q: vec2): f32 { ${held('dpdx(x)', 'q.x > 0.')} return f(q.y); }\n`;
    const wgsl = wgslOf(fragment('return vec4(g(q));', helper));
    const called = wgsl.slice(wgsl.indexOf('fn g('), wgsl.indexOf('@fragment'));
    expect(called).toMatch(/^  let hoist_d\w* = dpdx\(/m);
    expect(called.indexOf('dpdx(')).toBeLessThan(called.indexOf('switch '));
    expect(called.slice(called.indexOf('switch '))).not.toMatch(/dpdx\(|g_value/);
  });

  it('computes the gradients of an implicit-LOD sample ahead of the switch', () => {
    const body = `let f: (x: vec2) => vec4 = (x: vec2): vec4 => vec4(x, 0., 1.);
      if (q.x > 0.) { f = (x: vec2): vec4 => textureSample(t, s, x); } return f(q);`;
    const wgsl = wgslOf(fragment(body));
    expect(beforeSwitch(wgsl, 'dpdx(')).toBe(true);
    expect(wgsl).toContain('textureSampleGrad(');
  });

  it('computes the gradients of a biased sample ahead of the switch', () => {
    const body = `let f: (x: vec2) => vec4 = (x: vec2): vec4 => vec4(x, 0., 1.);
      if (q.x > 0.) { f = (x: vec2): vec4 => textureSampleBias(t, s, x, 1.); } return f(q);`;
    const wgsl = wgslOf(fragment(body));
    expect(beforeSwitch(wgsl, 'dpdx(')).toBe(true);
    expect(wgsl).toContain('textureSampleGrad(');
  });

  it('refuses a sample that has no gradient form', () => {
    const body = `let f: (x: vec2) => f32 = (x: vec2): f32 => x.x;
      if (q.x > 0.) { f = (x: vec2): f32 => textureSampleCompare(td, sc, x * st[1], 0.5); }
      st[1] = 2.; return vec4(f(q));`;
    bothRefuse(
      fragment(
        body,
        `declare const td: texture_depth_2d;
declare const sc: sampler_comparison;
declare const st: storage<array<f32>, "read_write">;
`,
      ),
      'TS8052',
      'textureSampleCompare() is reached in code that a union tag or a held function chooses, ' +
        'and the choice reads "q" (a fragment input at @location(0)), which WGSL\'s ' +
        'derivative_uniformity rule refuses: the implicit level of detail is a difference ' +
        'between neighbouring invocations, and one that did not run has no value to difference ' +
        'against. The compiler could not compute the gradients before the choice: "td" is a ' +
        'depth texture, which has no gradient form, and its arguments are computed in the code ' +
        'that is chosen. Move the call above the choice and select from its result, or call ' +
        'textureSampleLevel or textureSampleGrad with the level or the gradients you want.',
    );
  });

  it('computes each derivative of two nested choices ahead of both switches', () => {
    const body = `${held('dpdx(x)', 'q.y > 0.')}
      let h: (x: f32) => f32 = (x: f32): f32 => x + 1.; if (q.y > 0.) { h = (x: f32): f32 => dpdy(x); }
      return vec4(h(f(q.y)));`;
    const wgsl = wgslOf(fragment(body));
    const calls = wgsl.slice(wgsl.indexOf('@fragment')).split('\n');
    const derivatives = calls.filter((line) => /dpd[xy]\(/.test(line));
    expect(derivatives.length).toBeGreaterThan(0);
    for (const line of derivatives) expect(line).toMatch(/^  let /);
  });

  it('computes the derivative of a held call in the argument of another one ahead', () => {
    const body = `const h = q.x > 0. ? twice : more; const d = k > 0. ? slope : twice;
      return vec4(h(d(q.y)));`;
    const helpers = `function twice(x: f32): f32 { return x * 2.; }
function more(x: f32): f32 { return x + 3.; }
function slope(x: f32): f32 { return dpdx(x); }
`;
    const wgsl = wgslOf(fragment(body, helpers));
    const inner = wgsl.indexOf('switch d.tag');
    const outer = wgsl.indexOf('switch h.tag');
    expect(inner).toBeGreaterThan(0);
    expect(outer).toBeGreaterThan(inner);
    expect(wgsl.slice(inner, outer)).toMatch(/^  let hoist_d\w* = dpdx\(_arg\)/m);
    expect(wgsl.slice(outer)).not.toMatch(/dpdx\(|slope\(/);
  });

  it('takes a held call that is uniform in the argument of one that is not', () => {
    const source = `"use typeshade";
class U { k: f32; }
declare const u: uniform<U>;
function A(x: f32): f32 { return x * 2.; }
function C(x: f32): f32 { return x + 3.; }
function E(x: f32): f32 { return dpdx(x); }
function G(x: f32): f32 { return x; }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const h = uv.x > 0.5 ? A : C;
  const d = u.k > 0.5 ? E : G;
  let n = uv.x; if (u.k > 3.) { n = 2.; }
  n = h(d(n));
  return vec4(n);
}`;
    const wgsl = wgslOf(source);
    const outer = wgsl.slice(wgsl.indexOf('switch h.tag'));
    expect(wgsl.indexOf('switch d.tag')).toBeLessThan(wgsl.indexOf('switch h.tag'));
    expect(outer).not.toMatch(/dpdx\(|E\(|switch d\.tag/);
  });

  it('keeps the call where the choice is uniform', () => {
    const wgsl = wgslOf(fragment(`${held('dpdx(x)', 'k > 0.')} return vec4(f(q.y));`));
    expect(wgsl).not.toContain('hoist_d');
  });

  it('refuses a derivative that the compiler cannot compute ahead of the switch', () => {
    const body = `${held('dpdx(x * f32(atomicLoad(a)))', 'q.x > 0.')} return vec4(f(q.y));`;
    bothRefuse(
      fragment(body, 'declare const a: storage<atomic<u32>, "read_write">;\n'),
      'TS8052',
      'dpdx() is reached in code that a union tag or a held function chooses, and the choice ' +
        'reads "q" (a fragment input at @location(0)), which WGSL\'s derivative_uniformity rule ' +
        'refuses: it differences neighbouring invocations, and one that did not run has no value ' +
        'to difference against. The compiler could not compute it before the choice: its operand ' +
        'depends on an atomic operation. Compute the value it differences before the choice, ' +
        'call dpdx() there, and use the result inside.',
    );
  });
});

const REFUSED =
  'subgroupAdd() is reached in code that a union tag or a held function chooses, and the ' +
  'choice reads "id" (@builtin(local_invocation_id)), and every invocation of the subgroup ' +
  "has to reach it together: WGSL's subgroup_uniformity rule refuses the call where one " +
  'may not. Call it before the choice, or choose on a value the whole workgroup shares (a ' +
  'uniform, a module const, builtin<"workgroup_id">).';

describe('a subgroup call in a case that a held function chooses (Rule 8.5)', () => {
  const sum = (cond: string): string => compute(`${held('subgroupAdd(x)', cond)} o[id.x] = f(1.);`);

  it('refuses it where the choice is not uniform', () => {
    bothRefuse(sum('id.x > 1'), 'TS8052', REFUSED);
  });

  it('takes it where the choice is uniform', () => {
    bothTake(sum('k > 0.'));
  });

  const twice = (cond: string): string =>
    compute(`${held('subgroupAdd(x)', cond)} o[id.x] = f(1.) + f(1.);`);

  it('refuses a repeated call where the choice is not uniform', () => {
    bothRefuse(twice('id.x > 1'), 'TS8052', REFUSED);
  });

  it('takes a repeated call where the choice is uniform', () => {
    bothTake(twice('k > 0.'));
  });
});

describe('a repeated call that takes a derivative in a case that is not uniform (Rule 8.5)', () => {
  it('computes the derivative ahead of the switch', () => {
    const wgsl = wgslOf(fragment(`${held('dpdx(x)', 'q.x > 0.')} return vec4(f(q.x) + f(q.x));`));
    expect(beforeSwitch(wgsl, 'dpdx(')).toBe(true);
  });

  it('computes the gradients of a sample ahead of the switch', () => {
    const body = `let f: (x: f32) => vec4 = (x: f32): vec4 => vec4(x);
      if (q.x > 0.) { f = (x: f32): vec4 => textureSample(t, s, vec2(x)); } return f(q.x) + f(q.x);`;
    const wgsl = wgslOf(fragment(body));
    expect(beforeSwitch(wgsl, 'dpdx(')).toBe(true);
    expect(wgsl).toContain('textureSampleGrad(');
  });
});

describe('an argument that must run once, given to a held function (Rule 8.5)', () => {
  const chosen = `let g: (x: f32) => f32 = (x: f32): f32 => x * 2.;
    if (q.x > 0.) { g = (x: f32): f32 => x + 3.; }`;
  const count = (text: string, call: string): number => text.split(call).length - 1;

  it('samples once, ahead of the switch', () => {
    const wgsl = wgslOf(fragment(`${chosen} return vec4(g(textureSample(t, s, q).x));`));
    expect(count(wgsl, 'textureSample')).toBe(1);
    expect(wgsl).toMatch(/^  let _arg = textureSample\(t, s, q\)\.x;/m);
  });

  it('calls a function that samples in a loop ahead of the switch', () => {
    const fbm = `function fbm(p: vec2): f32 { let r = 0.; let a = p;
      for (let i = 0; i < 4; i++) { r += textureSample(t, s, a).x; a = a * 2.; } return r; }
`;
    const wgsl = wgslOf(fragment(`${chosen} return vec4(g(fbm(q)));`, fbm));
    expect(wgsl).toMatch(/^  let _arg = fbm\(q\);/m);
    expect(wgsl.slice(wgsl.indexOf('switch g.tag'))).not.toContain('fbm(');
  });

  it('samples once where the held function is a parameter', () => {
    const helper = `function use(g: (x: f32) => f32, p: vec2): f32 {
      return g(textureSample(t, s, p).x); }
`;
    const wgsl = wgslOf(fragment(`${chosen} return vec4(use(g, q));`, helper));
    expect(count(wgsl, 'textureSample')).toBe(1);
    expect(wgsl).toMatch(/^  let _arg = textureSample\(t, s, p\)\.x;/m);
  });

  it('runs a subgroup call once, ahead of the switch', () => {
    const body = `${held('x + 1.', 'id.x > 1')} o[id.x] = f(subgroupAdd(1.));`;
    const wgsl = wgslOf(compute(body));
    expect(count(wgsl, 'subgroupAdd(')).toBe(1);
    expect(wgsl).toMatch(/^  let _arg = subgroupAdd\(1\.0\);/m);
  });

  it('grows by one switch for each nested call', () => {
    const switches = (depth: number): number => {
      const nested = `${'f('.repeat(depth)}q.y${')'.repeat(depth)}`;
      return count(
        wgslOf(fragment(`${held('dpdx(x)', 'q.x > 0.')} return vec4(${nested});`)),
        'switch f.tag',
      );
    };
    expect(switches(6)).toBe(6);
  });

  it('reports one error for an unknown name in a deep nest', () => {
    const nested = `${'g('.repeat(24)}missing${')'.repeat(24)}`;
    const { compiler } = bothHalves(fragment(`${chosen} return vec4(${nested});`));
    expect(compiler).toEqual(['typeshade TS8022: Unknown identifier "missing".']);
  });

  it('reports one error for an unknown name in a deep nest of optional parameters', () => {
    const declared = `function add(x: f32, y: f32 = 1.): f32 { return x + y; }
function scale(x: f32, y: f32 = 2.): f32 { return x * y; }
`;
    const optional = 'const h: (x: f32, y?: f32) => f32 = q.x > 0. ? add : scale;';
    const nested = `${'h(1., '.repeat(24)}missing${')'.repeat(24)}`;
    const { compiler } = bothHalves(fragment(`${optional} return vec4(${nested});`, declared));
    expect(compiler).toEqual(['typeshade TS8022: Unknown identifier "missing".']);
  });

  it('keeps the argument on the right of && where it runs only there', () => {
    const count1 = `let n: f32 = 0.;
function step1(x: f32): f32 { n += 1.; return x; }
`;
    const body = `${chosen} const b = q.y > 0. && g(step1(q.x)) > 0.; return vec4(b ? 1. : 0., n, 0., 1.);`;
    const { result } = bothTake(fragment(body, count1));
    for (const run of [compileModule, compileModuleJs]) {
      expect(run(result.module).fns.fs!([1, -1]), run.name).toEqual([0, 0, 0, 1]);
      expect(run(result.module).fns.fs!([1, 1]), run.name).toEqual([1, 1, 0, 1]);
    }
  });

  it('runs a condition that writes once, where both arms hold a derivative', () => {
    const write = `let n: f32 = 0.;
function bump(y: f32): f32 { n += y; return y; }
`;
    const body = `${chosen} const r = bump(q.y) > 0. ? g(dpdx(q.x)) : g(dpdx(q.y)); return vec4(n + r * 0., n, n, n);`;
    const { result } = bothTake(fragment(body, write));
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module, { gpuStubs: true }).fns.fs!([1, 5]), run.name).toEqual([
        5, 5, 5, 5,
      ]);
  });

  it('calls the function that the variable held before an argument replaced it', () => {
    const body = `const c = q.x * 10.; let g: (x: f32) => f32 = (x: f32): f32 => x + c;
      const swap = (): f32 => { g = (x: f32): f32 => x * 100.; return 2.; };
      const r = g(swap()); return vec4(r, g(1.), 0., 1.);`;
    const { result } = bothTake(fragment(body));
    for (const run of [compileModule, compileModuleJs])
      expect(run(result.module).fns.fs!([1, 0]), run.name).toEqual([12, 100, 0, 1]);
  });

  it('passes the arguments and the function in written order', () => {
    const body = `let n = 1.; const bump = (): f32 => { n += 1.; return n; };
      const a: (x: f32, y: f32) => f32 = (x: f32, y: f32): f32 => x * 10. + y;
      let g = a; if (q.x > 0.) { g = (x: f32, y: f32): f32 => x * 100. + y; }
      const r = g(n, bump()); return vec4(r, n, 0., 1.);`;
    const { result } = bothTake(fragment(body));
    for (const run of [compileModule, compileModuleJs]) {
      expect(run(result.module).fns.fs!([-1, 0]), run.name).toEqual([12, 2, 0, 1]);
      expect(run(result.module).fns.fs!([1, 0]), run.name).toEqual([102, 2, 0, 1]);
    }
  });
});

describe('an operand of a union value that must run once (Rule 8.5)', () => {
  const FIRST = `function first(v: f32 | vec2): f32 { return typeof v === "number" ? v : v.x; }
`;

  it('samples once, ahead of the switch', () => {
    const body = `let u: f32 | vec2 = q.x; if (q.x > 0.) { u = q; }
      return vec4(first(u * textureSample(t, s, q).x));`;
    const wgsl = wgslOf(fragment(body, FIRST));
    expect(wgsl.split('textureSample').length - 1).toBe(1);
    expect(beforeSwitch(wgsl, 'textureSample(')).toBe(true);
  });

  const start = 'let u: f32 | vec2 = 1.; if (id.x > 1) { u = vec2(2.); }';

  it('runs a subgroup call once, ahead of the switch', () => {
    const wgsl = wgslOf(compute(`${start} o[id.x] = first(u * subgroupAdd(1.));`, FIRST));
    expect(wgsl.split('subgroupAdd(').length - 1).toBe(1);
    expect(wgsl.indexOf('subgroupAdd(')).toBeLessThan(wgsl.indexOf('switch u.tag'));
  });

  it('refuses a derivative of a union value that changes in a loop', () => {
    const body = `let u: f32 | vec2 = q.x; let r = 0.;
      for (let i = 0; f32(i) < q.y; i++) {
        if (q.x > f32(i)) { u = q; } const d = dpdx(u); r += typeof d === "number" ? d : d.x;
      } return vec4(r);`;
    bothRefuse(
      fragment(body),
      'TS8052',
      'dpdx() is reached in a loop whose condition reads "q" (a fragment input at ' +
        "@location(0)), which WGSL's derivative_uniformity rule refuses: it differences " +
        'neighbouring invocations, and one that did not run has no value to difference against. ' +
        'The compiler could not compute it before the loop: its operand changes on each ' +
        'iteration of a loop that not every invocation runs. Compute the value it differences ' +
        'before the loop, call dpdx() there, and use the result inside.',
    );
  });
});

describe('a value that a held function captures (Rule 8.5)', () => {
  const capture = (cond: string): string =>
    `const c = q.y + 3.; let f: (x: f32) => f32 = (x: f32): f32 => x;
      if (${cond}) { f = (x: f32): f32 => dpdxFine(x * c); }`;
  const refusal = (past: string, reached: string): string =>
    `dpdxFine() is reached ${reached} "q" (a fragment input at @location(0)), which WGSL's ` +
    'derivative_uniformity rule refuses: it differences neighbouring invocations, and one ' +
    `that did not run has no value to difference against. The compiler could not compute it ` +
    `before ${past}: its operand reads a value that the chosen function captured, and a ` +
    'neighbouring invocation that chose another function can hold another value in its place. ' +
    `Compute the value it differences before ${past}, call dpdxFine() there, and use the result inside.`;

  it('refuses a derivative of it where the choice is not uniform', () => {
    bothRefuse(
      fragment(`${capture('q.x > 1.')} return vec4(f(q.x));`),
      'TS8052',
      refusal(
        'the choice',
        'in code that a union tag or a held function chooses, and the choice reads',
      ),
    );
  });

  it('refuses it in a branch too', () => {
    const body = `${capture('q.x > 1.')} let r = 0.; if (q.y > 0.) { r = f(q.x); } return vec4(r);`;
    bothRefuse(fragment(body), 'TS8052', refusal('the branch', 'under'));
  });

  it('takes a derivative of it where the choice is uniform', () => {
    bothTake(fragment(`${capture('k > 1.')} return vec4(f(q.x));`));
    bothTake(
      fragment(`${capture('k > 1.')} let r = 0.; if (q.y > 0.) { r = f(q.x); } return vec4(r);`),
    );
  });

  it('takes a derivative that does not read it', () => {
    const body = `const c = q.y; let f: (x: f32) => f32 = (x: f32): f32 => x;
      if (q.x > 0.) { f = (x: f32): f32 => dpdxFine(x) * c; } return vec4(f(q.x));`;
    expect(beforeSwitch(wgslOf(fragment(body)), 'dpdxFine(')).toBe(true);
  });

  it('takes a derivative of the result of the call', () => {
    const body = `const c = q.y; let f: (x: f32) => f32 = (x: f32): f32 => x;
      if (q.x > 0.) { f = (x: f32): f32 => x * c; }
      let r = 0.; if (q.y > 0.) { r = dpdxFine(f(q.x)); } return vec4(r);`;
    bothTake(fragment(body));
  });

  it('takes the derivative that the text tells the author to compute first', () => {
    const body = `const c = q.y; const d = dpdxFine(q.x * c); let f: (x: f32) => f32 = (x: f32): f32 => x;
      if (q.x > 0.) { f = (x: f32): f32 => d + x; } return vec4(f(q.x));`;
    bothTake(fragment(body));
  });
});

describe('the text for a captured variable (Rule 12.5)', () => {
  it('names the choice and the captured variable of a derivative', () => {
    const body = `let a = 1.; let f: (x: f32) => f32 = (x: f32): f32 => x;
      if (q.x > 0.) { f = (x: f32): f32 => dpdx(x * a); } a = 2.; return vec4(f(q.x));`;
    bothRefuse(
      fragment(body),
      'TS8052',
      'dpdx() is reached in code that a union tag or a held function chooses, and the choice ' +
        'reads "q" (a fragment input at @location(0)), which WGSL\'s derivative_uniformity rule ' +
        'refuses: it differences neighbouring invocations, and one that did not run has no value ' +
        'to difference against. The compiler could not compute it before the choice: its operand ' +
        'reads a captured variable, which the compiler keeps in a module variable that the ' +
        'program writes. Compute the value it differences before the choice, call dpdx() there, ' +
        'and use the result inside.',
    );
  });

  const holds = (what: string): string =>
    'subgroupAdd() is reached in code that a union tag or a held function chooses, and the ' +
    `choice reads a function value that holds ${what}, and every invocation of the subgroup has ` +
    "to reach it together: WGSL's subgroup_uniformity rule refuses the call where one may not. " +
    'Call it before the choice, or pass that value to the function as an argument, so that it ' +
    'captures nothing.';

  it('says what a function value holds where the choice itself is uniform', () => {
    const start = `let a = 1.; let f: (x: f32) => f32 = (x: f32): f32 => x;
      if (k > 0.) { f = (x: f32): f32 => subgroupAdd(x) * a; } a = 2.; o[id.x] = f(1.);`;
    bothRefuse(
      compute(start),
      'TS8052',
      holds(
        'a captured variable, which the compiler keeps in a module variable that each ' +
          'invocation owns',
      ),
    );
    const captured = `const c = f32(id.x); let f: (x: f32) => f32 = (x: f32): f32 => x;
      if (k > 1.) { f = (x: f32): f32 => subgroupAdd(x) * c; } o[id.x] = f(1.);`;
    bothRefuse(compute(captured), 'TS8052', holds('"id" (@builtin(local_invocation_id))'));
  });

  it('takes the program that passes the value as an argument', () => {
    const body = `const c = f32(id.x); let f: (x: f32, c: f32) => f32 = (x: f32, c: f32): f32 => x;
      if (k > 1.) { f = (x: f32, c: f32): f32 => subgroupAdd(x) * c; } o[id.x] = f(1., c);`;
    bothTake(compute(body));
  });
});

describe('a held call in an arm of a ?: (Rule 8.5)', () => {
  const HELPERS = `function sum(x: f32): f32 { return subgroupAdd(x); }
function twice(x: f32): f32 { return x * 2.; }
`;

  it('refuses its subgroup call where only the ?: is not uniform', () => {
    const body = 'const g = k > 0. ? sum : twice; o[id.x] = f32(id.x) > 1. ? g(1.) : 2.;';
    bothRefuse(
      compute(body, HELPERS),
      'TS8052',
      'subgroupAdd() is reached in an arm of a ?: whose condition reads "id" ' +
        '(@builtin(local_invocation_id)), and every invocation of the subgroup has to reach it ' +
        "together: WGSL's subgroup_uniformity rule refuses the call where one may not. Call it " +
        'before the ?:, or make the condition a value the whole workgroup shares (a uniform, a ' +
        'module const, builtin<"workgroup_id">).',
    );
  });
});

describe('an arm that match-lower runs ahead of its switch (Rule 8.5)', () => {
  const id: Expr = { op: 'param', type: f32T, name: 'id' };
  const slope: Expr = { op: 'call', type: f32T, fn: 'dpdx', args: [id] };
  const match = (scrutinee: Expr, arm: Expr): Expr => ({
    op: 'matchExpr',
    type: f32T,
    scrutinee,
    cases: [[0, arm]],
    default: lit(2),
  });
  const refused = (expr: Expr): readonly string[] =>
    uniformityViolations({
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'fs',
          stage: 'fragment',
          params: [{ name: 'id', type: f32T, location: 0 }],
          ret: f32T,
          body: [{ s: 'return', expr }],
        },
      ],
    } as unknown as ModuleDecl).map((v) => `${v.callee} ${v.via}`);

  it('takes a derivative in a uniform match inside a match that is not', () => {
    expect(refused(match(id, match(lit(0), slope)))).toEqual([]);
  });

  it('refuses a derivative in the arm itself', () => {
    expect(refused(match(id, slope))).toEqual(['dpdx dispatch']);
  });
});
