import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import type { Expr, ModuleDecl } from '../../ir/nodes.js';
import { f32T, structT, u32T } from '../../ir/types.js';
import { uniformityViolations } from '../uniformity.js';

const HEAD = `"use typeshade";
type Fn = (x: f32) => f32;
declare const k: uniform<f32>;
function twice(x: f32): f32 { return x * 2.; }
function made(c: f32): Fn { return (x: f32): f32 => dpdx(x * c); }
function other(c: f32): Fn { return (x: f32): f32 => x + c; }
class Held { c: f32; f: Fn; constructor(c: f32, f: Fn) { this.c = c; this.f = f; } }
function run(f: Fn, x: f32): f32 { return f(x); }
`;

const fragment = (body: string, helpers = ''): string =>
  `${HEAD}${helpers}@fragment export function fs(q: location<0, vec2>): vec4 { ${body} }`;

const withoutUnused = (source: string): string =>
  ['made', 'other']
    .filter((name) => source.split(`${name}(`).length === 2)
    .reduce((text, name) => text.replace(new RegExp(`function ${name}.*\n`), ''), source);

const compute = (body: string): string => `"use typeshade";
declare const o: storage<array<f32>, "read_write">;
declare const k: uniform<f32>;
@compute([4]) export function main(id: builtin<"local_invocation_id">): void {
  const nu = f32(id.x); ${body} }`;

const CAPTURED = 'its operand reads a value that the chosen function captured';

const refusalAt = (source: string, call: string): string => {
  const { result, compiler, editor } = bothHalves(source);
  expect(compiler).toHaveLength(1);
  expect(editor).toEqual(compiler);
  const { start, length, code, message } = result.diagnostics[0]!;
  expect(code).toBe('TS8052');
  expect(source.slice(start, start + length)).toBe(call);
  return message;
};

describe('a captured value under a choice that is not known (Rule 8.5)', () => {
  const branch = (call: string): string =>
    `let r = 0.; if (q.x > 0.) { r = ${call}; } return vec4(r);`;

  it.each([
    ['a function made by a call', `const f = made(q.y); ${branch('f(q.y)')}`],
    [
      'two functions made by calls',
      `const f = made(k); const g = other(3.); ${branch('f(q.y) + g(q.y)')}`,
    ],
    [
      'a field that a constructor sets beside a value that is not uniform',
      `const h = new Held(q.x, made(k)); ${branch('h.f(q.y)')}`,
    ],
    [
      'a field of an object',
      `const h = { c: q.x, f: made(k) }; const g = other(1.); ${branch('h.f(q.y) + g(1.)')}`,
    ],
    [
      'an element of a constant index',
      `const h: array<Fn, 2> = [made(k), other(k)]; ${branch('h[0](q.y)')}`,
    ],
  ])('takes a derivative of it for %s', (_name, body) => {
    const { wgsl } = bothTake(fragment(body)).result;
    expect(wgsl!).toMatch(/dpdx\(/);
  });

  it('takes a parameter that two calls give functions of two choices', () => {
    const body = `const c = q.x; let f: Fn = twice; if (k > 0.) { f = (x: f32): f32 => dpdx(x * c); }
      const h = q.x > 0. ? twice : plain; return vec4(use(f, q.y) + use(h, q.x));`;
    const helpers = `function plain(x: f32): f32 { return x; }
function use(g: Fn, x: f32): f32 { if (x > 0.) { return g(x); } return 0.; }
`;
    bothTake(fragment(body, helpers));
  });

  it.each([
    ['a comparison chooses', 'const f = q.x > 0. ? made(k) : twice;', 'f(q.y)'],
    [
      'an assignment under a branch chooses',
      'let f: Fn = twice; if (q.x > 0.) { f = made(k); }',
      'f(q.y)',
    ],
    [
      'an index that is not uniform chooses',
      'const h: array<Fn, 2> = [made(k), twice];',
      'h[q.x > 0. ? 1 : 0](q.y)',
    ],
  ])('refuses it where %s', (_name, start, call) => {
    expect(refusalAt(fragment(`${start} return vec4(${call});`), 'dpdx(x * c)')).toContain(
      CAPTURED,
    );
  });
});

describe('a value of an unknown choice stays in its case (Rule 8.5)', () => {
  const afterChoice = (body: string, helpers = ''): void => {
    const { wgsl } = bothTake(fragment(body, helpers)).result;
    const entry = wgsl!.slice(wgsl!.indexOf('@fragment'));
    expect(wgsl!).toContain('dpdx(');
    expect(entry).toContain('switch ');
    expect(entry).not.toContain('dpdx(');
  };

  it('for a function made by a call that chooses', () => {
    afterChoice(
      'const f = pick(k, q.y); return vec4(f(q.y));',
      `function pick(a: f32, c: f32): Fn {
  if (a > 0.) { return (x: f32): f32 => dpdx(x * c); } return (x: f32): f32 => x + c; }
`,
    );
  });

  it('for an element of an index that all invocations share', () => {
    afterChoice(
      `const c = q.x; const h: array<Fn, 2> = [(x: f32): f32 => dpdx(x * c), twice];
       let r = 0.; for (let i = 0; i < 2; i++) { r += h[i](q.y); } return vec4(r);`,
    );
  });
});

describe('a choice that a loop or a call changes (Rule 8.5)', () => {
  const STATE = `declare const a: storage<atomic<u32>, "read_write">;
function fixed(x: f32): f32 { return dpdx(x * f32(atomicLoad(a))); }
`;
  const loop = (cond: string, start: string, next: string, helpers = ''): string =>
    fragment(
      `const c = q.y; let f: Fn = ${start}; let r = 0.;
       for (let i = 0; i < 4; i++) { r += f(q.x); if (${cond}) { f = ${next}; } } return vec4(r);`,
      helpers,
    ).replace(/function (made|other).*\n/g, '');
  const captured = (value: string): string => `(x: f32): f32 => ${value}`;

  it('refuses a derivative of a choice that an earlier iteration made not uniform', () => {
    const source = loop('q.x > 0.', captured('dpdx(x * c)'), 'twice');
    expect(refusalAt(source, 'dpdx(x * c)')).toContain(CAPTURED);
    bothTake(loop('k > 0.', captured('dpdx(x * c)'), 'twice'));
  });

  it('refuses one that cannot move where an earlier iteration chose another function', () => {
    const source = loop('k > 0.', captured('x * c'), 'fixed', STATE);
    expect(refusalAt(source, 'dpdx(x * f32(atomicLoad(a)))')).toContain(
      'a function value that holds "q" (a fragment input at @location(0))',
    );
  });

  const HOLDS =
    'the choice reads a function value that holds "q" (a fragment input at @location(0))';
  const READS = 'the choice reads "q" (a fragment input at @location(0))';
  const FIXED = 'dpdx(x * f32(atomicLoad(a)))';

  it.each([
    [
      'only the tag changes in a loop',
      `const c = q.y; let f: Fn = (x: f32): f32 => x * c; let r = q.y;
       for (let i = 0; i < 4; i++) { r += f(q.x); if (k > 0.) { f = fixed; } } return vec4(r);`,
      '',
      HOLDS,
    ],
    [
      'only the choice changes, two iterations later',
      `let f: Fn = other(q.y); let g: Fn = other(q.y); let h: Fn = other(q.y);
       const hs: array<Fn, 2> = [fixed, other(3.)]; let r = q.y;
       for (let i = 0; i < 4; i++) { r += f(q.x); f = g; g = h; h = hs[q.x > 0. ? 1 : 0]; }
       return vec4(r);`,
      '',
      READS,
    ],
    [
      'a function that captures nothing chooses',
      'const f = pick(q.x); return vec4(f(q.y));',
      'function pick(x: f32): Fn { return x > 0. ? twice : fixed; }\n',
      READS,
    ],
    [
      'a module variable holds the function',
      'cur = twice; if (q.x > 0.) { cur = fixed; } return vec4(cur(q.y));',
      'let cur: Fn;\n',
      'the choice reads "cur" (a module variable, which each invocation owns)',
    ],
    [
      'a function that calls itself hands it on',
      'return vec4(again(3., q.x > 0. ? fixed : twice, q.x));',
      `function again(n: f32, g: Fn, y: f32): f32 {
  if (n <= 0.) { return g(y); } return again(n - 1., g, y) * 2.; }
`,
      HOLDS,
    ],
  ])('refuses a derivative that cannot move where %s', (_name, body, helpers, reason) => {
    expect(refusalAt(withoutUnused(fragment(body, STATE + helpers)), FIXED)).toContain(reason);
  });

  it('refuses it in a function that a second call gives another choice', () => {
    const calls = (second: string): string =>
      fragment(
        `const c = q.y; const g = (x: f32): f32 => x * c; let h: Fn = g; if (k > 0.) { h = fixed; }
         return vec4(run(g, q.x) + ${second});`,
        STATE,
      );
    const call = 'dpdx(x * f32(atomicLoad(a)))';
    expect(refusalAt(calls('run(h, q.x)'), call)).toContain('a function value that holds "q"');
    expect(refusalAt(calls('h(q.x)'), call)).toContain('a function value that holds "q"');
  });
});

describe('a conditional that WGSL writes as an `if` (Rule 8.5)', () => {
  const arm = (value: string): string =>
    compute(`o[id.x] = nu > 1. ? ${value} : 2.;`).replace(
      '@compute',
      `let w: workgroup<f32>;
function same(x: f32): f32 { return x; }
@compute`,
    );

  it('refuses a load that the workgroup shares in an arm', () => {
    const load = 'workgroupUniformLoad(w)';
    expect(refusalAt(arm(load), load)).toContain('in an arm of a ?: whose condition reads "id"');
  });

  it('takes a subgroup call as an argument in an arm that stays `select`', () => {
    expect(bothTake(arm('same(subgroupAdd(nu))')).result.wgsl!).toContain('select(');
  });
});

describe('the place of a refusal in a call that a union chooses (Rule 12.5)', () => {
  it('is the call of the author', () => {
    const source = fragment(`let c: f32 | vec2 = q.x; if (q.y > 0.) { c = q; }
      let f: Fn = twice;
      if (q.x > 0.) { f = (x: f32): f32 => { const d = dpdx(c); return typeof d === "number" ? d : d.x; }; }
      return vec4(f(q.y));`);
    refusalAt(withoutUnused(source), 'dpdx(c)');
  });
});

describe('the cost of a nested choice (Rule 8.5)', () => {
  const held = structT('Held');
  const q: Expr = { op: 'param', type: f32T, name: 'q' };
  const made = (tag: number): Expr => ({
    op: 'construct',
    type: held,
    args: [{ op: 'lit', type: u32T, value: tag }],
  });
  const nested = (depth: number): Expr =>
    depth === 0
      ? made(0)
      : {
          op: 'select',
          type: held,
          cond: { op: 'compare', type: { kind: 'scalar', scalar: 'bool' }, cop: '>', a: q, b: q },
          ifTrue: made(depth),
          ifFalse: nested(depth - 1),
        };

  const visitsAt = (depth: number): number => {
    let visits = 0;
    const by = nested(depth);
    const m = {
      consts: [],
      structs: [{ name: 'Held', fields: [{ name: 'tag', type: u32T }] }],
      bindings: [],
      funcs: [
        {
          name: 'fs',
          stage: 'fragment',
          params: [{ name: 'q', type: f32T, location: 0 }],
          ret: f32T,
          body: [
            {
              s: 'return',
              expr: {
                op: 'matchExpr',
                type: f32T,
                scrutinee: { op: 'member', type: u32T, base: by, name: 'tag' },
                cases: [[0, { op: 'call', type: f32T, fn: 'dpdx', args: [q] }]],
                default: q,
              },
            },
          ],
        },
      ],
    } as unknown as ModuleDecl;
    const choosesBy = (type: { readonly kind: string }): 'function' | undefined => {
      visits++;
      return type.kind === 'struct' ? 'function' : undefined;
    };
    expect(uniformityViolations(m, { choosesBy })).toHaveLength(1);
    return visits;
  };

  it('grows with the depth of the choice, not with a power of it', () => {
    const step = visitsAt(5) - visitsAt(4);
    expect(step).toBeGreaterThan(0);
    expect(visitsAt(16) - visitsAt(15)).toBe(step);
  });
});
