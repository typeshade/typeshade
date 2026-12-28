// Verifies: Rule 6.12, Rule 7.9

import { describe, expect, it } from 'bun:test';
import { inline, obfuscate } from '../../emit-prod.js';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { lowerForGlsl } from '../backends/glsl/lowering.js';
import { wgslBackend } from '../backends/wgsl.js';
import { lowerWithEntries } from '../emit.js';
import type { Expr, ModuleDecl, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { blocksOf } from './derivative-rewrite/walk.js';
import { compileModule } from '../oracle.js';
import { grad } from './grad.js';
import { gvn } from './opt/gvn.js';
import { optimize } from './opt/optimize.js';
import { hostCallersOf } from './host-calls.js';

const HEAD = `"use typeshade";
@pure declare function h(x: f32): f32;
`;

const fragment = (body: string, decls = ''): string => `${HEAD}${decls}
@fragment
export function fs(q: location<0, vec2>): vec4 {
${body}
}
`;

const take = (source: string) =>
  bothTake(source, { allowedWarnings: ['Backend emit failed: the module needs host symbols'] });

const INPUTS: readonly (readonly [number, number])[] = [
  [-1.5, 0.3],
  [0.4, 1.2],
  [1.7, 2.6],
  [2.5, -1.1],
  [0, 0],
];

const lowerings = (m: ModuleDecl): readonly (readonly [string, ModuleDecl])[] => [
  ['WGSL', lowerWithEntries(m, wgslBackend, 'module')],
  ['GLSL', lowerForGlsl(m, {}, 'module')],
  ['optimize()', optimize(m)],
  [
    'inline({ maxGrowth })',
    inline({ opaque: 'all', maxGrowth: 1.5 }).transformIR!(
      lowerWithEntries(m, wgslBackend, 'module'),
    ),
  ],
  [
    'obfuscate()',
    obfuscate().reduce(
      (out, plugin) => plugin.transformIR?.(out) ?? out,
      lowerWithEntries(m, wgslBackend, 'module'),
    ),
  ],
  ['inline()', inline({ opaque: 'all' }).transformIR!(lowerWithEntries(m, wgslBackend, 'module'))],
];

function runsOf(module: ModuleDecl, q: readonly [number, number]) {
  const calls: number[] = [];
  const run = compileModule(module, {
    externs: {
      h: (x) => {
        calls.push(x as number);
        return Math.sin((x as number) * 1.3) * 2;
      },
    },
  });
  return { value: run.fns['fs']!([...q]) as number[] | undefined, calls };
}

function armsOf(e: Expr): readonly Expr[] {
  if (e.op === 'select') return e.cond.type.kind === 'scalar' ? [e.ifTrue, e.ifFalse] : [];
  return e.op === 'matchExpr' ? [...e.cases.map(([, v]) => v), e.default] : [];
}

function faults(m: ModuleDecl): readonly string[] {
  const { marked } = hostCallersOf(m);
  const out: string[] = [];
  const reaches = (e: Expr): boolean => {
    let found = false;
    eachExpr(e, (x) => {
      found ||= x.op === 'call' && marked.has(x.fn);
    });
    return found;
  };
  for (const f of m.funcs) {
    const local = new Set<string>();
    const gather = (s: Stmt): void => {
      if (s.s === 'let' || s.s === 'var') local.add(s.name);
      eachStmtExpr(s, () => {}, gather);
    };
    f.body.forEach(gather);
    const read = (e: Expr, seen: ReadonlySet<string>): void =>
      eachExpr(e, (x) => {
        if (armsOf(x).some(reaches)) out.push(`${f.name}: an arm runs a marked call early`);
        if (x.op === 'varref' && local.has(x.name) && !seen.has(x.name))
          out.push(`${f.name}: ${x.name} is read before it is declared`);
      });
    const walk = (body: readonly Stmt[], outer: ReadonlySet<string>): void => {
      const seen = new Set(outer);
      for (const s of body) {
        if (s.s === 'for') {
          const inner = new Set(seen);
          walk([s.init], inner);
          if (s.init.s === 'var' || s.init.s === 'let') inner.add(s.init.name);
          read(s.cond, inner);
          walk([s.update, ...s.body], inner);
          continue;
        }
        eachStmtExpr(
          s,
          (e) => read(e, seen),
          () => {},
        );
        for (const block of blocksOf(s)) walk(block, seen);
        if (s.s === 'let' || s.s === 'var') seen.add(s.name);
      }
    };
    walk(f.body, new Set());
  }
  return out;
}

const times = (calls: readonly number[], x: number): number =>
  calls.filter((c) => Math.abs(c - x) < 1e-6).length;

function expectNoExtraRun(source: string, unmarkedCompiles = true): void {
  const marked = take(source).result;
  const plain = unmarkedCompiles ? take(source.replace('@pure ', '')).result : marked;
  for (const [target, lowered] of lowerings(marked.module)) {
    if (target !== 'optimize()') expect([target, faults(lowered)]).toEqual([target, []]);
    for (const q of INPUTS) {
      const program = runsOf(plain.module, q);
      const emitted = runsOf(lowered, q);
      expect([target, q, emitted.value]).toEqual([target, q, program.value]);
      for (const x of emitted.calls)
        expect([target, q, x, times(emitted.calls, x) <= times(program.calls, x)]).toEqual([
          target,
          q,
          x,
          true,
        ]);
    }
  }
}

const texts = (source: string): readonly string[] => {
  const { result } = take(source);
  return [result.wgsl!, result.glsl!.fragment];
};

const count = (text: string, part: string): number => text.split(part).length - 1;

const KILL = 'function kill(x: f32): f32 { if (x > 0.) { discard; } return 1.; }';

const G = 'function g(x: f32): f32 { return h(x) * 2.; }';

const CHAIN = `function g(x: f32): f32 { return middle(x); }
function middle(x: f32): f32 { return h(x) * 2.; }`;

const CONDITIONAL: readonly (readonly [string, (call: string) => string])[] = [
  [
    'a branch before a discard and the statement after it',
    (c) => `let r = 0.;
  if (q.y > 0.) { r += ${c}; }
  if (q.x > 0.) { discard; }
  r += ${c};
  return vec4(r);`,
  ],
  [
    'a branch before a continue and the statement after it',
    (c) => `let r = 0.;
  for (let i = 0; i < 3; i++) {
    if (q.y > 0.) { r += ${c}; }
    if (q.x > 0.) { continue; }
    r += ${c};
  }
  return vec4(r);`,
  ],
  [
    'two calls in one arm',
    (c) => `let r = 0.;
  if (q.x > 0.) { if (q.y > 0.) { r += ${c}; } r += ${c} * 2.; r += ${c} * 3.; }
  return vec4(r);`,
  ],
  [
    'an arm of ?: with a struct',
    (c) => `const p = q.x > 0. ? mk(${c}) : mk(1.);
  return vec4(p.a);`,
  ],
  [
    'two branches with one equal call each',
    (c) => `let r = 0.;
  if (q.x > 0.) { r += ${c}; }
  if (q.x > 1.) { r += ${c}; }
  return vec4(r);`,
  ],
  [
    'a loop that can run zero times',
    (c) => `let r = 0.;
  for (let i = 0; i < i32(q.x); i++) { r += ${c}; }
  return vec4(r);`,
  ],
  [
    'a call in a branch inside a loop',
    (c) => `let r = 0.;
  for (let i = 0; i < 4; i++) { if (f32(i) > q.x) { r += ${c}; } }
  return vec4(r);`,
  ],
  [
    'a loop that returns before the call',
    (c) => `let r = 0.;
  for (let i = 0; i < 4; i++) { if (q.x > 0.) { return vec4(1.); } r += ${c}; }
  return vec4(r);`,
  ],
  ['an arm of ?:', (c) => `return vec4(q.x > 0. ? ${c} : 1.);`],
  ['both arms of ?: with a vector', (c) => `return q.x > 0. ? vec4(${c}) : vec4(1.);`],
  [
    'the right operand of &&',
    (c) => `const b = q.x > 0. && ${c} > 0.;
  return vec4(b ? 1. : 0.);`,
  ],
  [
    'the right operand of ||',
    (c) => `const b = q.x > 0. || ${c} > 0.;
  return vec4(b ? 1. : 0.);`,
  ],
  [
    'a chain of &&',
    (c) => `let r = 0.;
  if (q.x > 0. && q.y > 0. && q.x + q.y > 1. && ${c} > 0.) { r = 1.; }
  return vec4(r);`,
  ],
  [
    'an else-if condition',
    (c) => `let r = 0.;
  if (q.x > 0.) { r = 1.; } else if (${c} > 0.) { r = 2.; }
  return vec4(r);`,
  ],
  [
    'one case of a switch',
    (c) => `let r = 0.;
  switch (i32(q.x)) { case 0: { r = ${c}; break; } case 1: { r = ${c} * 3.; break; } default: {} }
  return vec4(r);`,
  ],
  [
    'after an early return',
    (c) => `if (q.x > 0.) { return vec4(0.); }
  return vec4(${c} + ${c});`,
  ],
  [
    'calls on both sides of a discard',
    (c) => `let r = 0.;
  if (q.y > 0.) { r += ${c}; }
  if (q.x > 0.) { discard; }
  if (q.y > 1.) { r += ${c}; }
  return vec4(r);`,
  ],
  [
    'calls on both sides of an early return',
    (c) => `let r = 0.;
  if (q.y > 0.) { r += ${c}; }
  if (q.x > 0.) { return vec4(r); }
  r += ${c};
  return vec4(r);`,
  ],
  [
    'a while loop',
    (c) => `let r = 0.;
  let i = 0;
  while (i < i32(q.x)) { r += ${c} + ${c}; i++; }
  return vec4(r);`,
  ],
  [
    'a while condition',
    (c) => `let r = 0.;
  let i = 0;
  if (q.x > 0.) { while (${c} > f32(i) && i < 3) { i++; } r = ${c}; }
  return vec4(r, f32(i), 0., 1.);`,
  ],
  [
    'a loop condition with ?:',
    (c) => `let r = 0.;
  let i = 0;
  while (q.x > 0. ? ${c} > f32(i) && i < 3 : i < 1) { r += 1.; i++; }
  return vec4(r, f32(i), 0., 1.);`,
  ],
  [
    'a loop condition that does not change',
    (c) => `let r = 0.;
  for (let i = 0; i < 3 && (q.x > 0. ? ${c} < 3. : true); i++) { r += 1.; }
  return vec4(r);`,
  ],
  [
    'a chain of four else-if conditions',
    (c) => `let r = 0.;
  if (q.x > 2.) { r = 1.; } else if (${c} > 1.) { r = 2.; } else if (${c} > 0.) { r = 3.; }
  else if (${c} * 2. > 0.) { r = 4.; } else if (${c} * 3. > 0.) { r = 5.; }
  return vec4(r);`,
  ],
  [
    'a chain of && six deep',
    (c) => `let r = 0.;
  if (q.x > 0. && ${c} > 0. && ${c} * 2. > 0. && ${c} * 3. > 0. && ${c} * 4. > 0. && ${c} * 5. > 0.) {
    r = 1.;
  }
  return vec4(r);`,
  ],
  [
    'equal calls after a function that discards, in one statement',
    (c) => `let r = kill(q.x) + ${c} * 2.;
  r += ${c} * 2.;
  return vec4(r);`,
  ],
  [
    'a call after a function that discards, in a loop that runs',
    (c) => `let r = 0.;
  for (let i = 0; i < 100; i++) { const a = kill(q.x); const b = ${c} * 2.; r = r * 0.5 + a + b; }
  return vec4(r);`,
  ],
  [
    'a return in a branch before two equal calls',
    (c) => `if (q.x > 0.) { return vec4(${c}); }
  const a = ${c} * 2.;
  const b = ${c} * q.x;
  return vec4(a, b, a, b);`,
  ],
  [
    'after a discard',
    (c) => `if (q.x > 0.) { discard; }
  return vec4(${c} + ${c});`,
  ],
];

const shape = (name: string): string => CONDITIONAL.find(([n]) => n === name)![1]('h(q.y)');

describe('a marked call never runs where the program does not run it (change 0218, P2)', () => {
  const DECLS = `class P { a: f32 = 0.; }
${KILL}
function mk(x: f32): P { let p = new P(); p.a = x; return p; }`;

  it.each(CONDITIONAL)('%s', (_what, body) => {
    expectNoExtraRun(fragment(body('h(q.y)'), DECLS));
  });

  it.each(CONDITIONAL)('%s, through a function of the file', (_what, body) => {
    expectNoExtraRun(fragment(body('g(q.y)'), `${G}\n${DECLS}`));
  });

  it.each(CONDITIONAL)(
    '%s, through a chain of two functions written caller first',
    (_what, body) => {
      expectNoExtraRun(fragment(body('g(q.y)'), `${CHAIN}\n${DECLS}`));
    },
  );
});

describe('each pass that moves code keeps a marked call where it runs (change 0218, P2)', () => {
  it('cse: two equal calls in two branches stay in them', () => {
    for (const text of texts(fragment(shape('two branches with one equal call each')))) {
      expect(count(text, 'h(q.y)')).toBe(2);
    }
  });

  it('cse: one call before an if stands for an equal call in each arm', () => {
    for (const text of texts(
      fragment(`let r = 0.;
  if (q.x > 0.) { r = h(q.y); } else { r = h(q.y) * 3.; }
  return vec4(r);`),
    )) {
      expect(count(text, 'h(q.y)')).toBe(1);
      expect(text.indexOf('h(q.y)')).toBeLessThan(text.indexOf('if ('));
    }
  });

  it('cse: two equal calls of one arm share one value in that arm', () => {
    for (const text of texts(
      fragment(`let r = 0.;
  if (q.x > 0.) { if (q.y > 0.) { r += h(q.y); r += h(q.y) * 2.; } }
  return vec4(r);`),
    )) {
      expect(count(text, 'h(q.y)')).toBe(1);
      expect(text.indexOf('h(q.y)')).toBeGreaterThan(text.indexOf('if ('));
    }
  });

  it('cse: two equal calls share one value', () => {
    for (const text of texts(fragment('return vec4(h(q.y) + h(q.y));'))) {
      expect(count(text, 'h(q.y)')).toBe(1);
    }
  });

  it('licm: a call stays in a loop that can run zero times', () => {
    for (const text of texts(fragment(shape('a loop that can run zero times')))) {
      expect(text.indexOf(' h(')).toBeGreaterThan(text.indexOf('for ('));
    }
  });

  it('if-convert: a branch that holds a call stays a branch', () => {
    const source = fragment(`let r = 1.;
  if (q.x > 0.) { r = h(q.y); }
  return vec4(r);`);
    for (const text of texts(source)) {
      expect(text.indexOf('h(q.y)')).toBeGreaterThan(text.indexOf('if ('));
    }
    expectNoExtraRun(source);
  });

  it('gvn and unroll: a call of a counted loop runs no more often than the loop', () => {
    const source = fragment(`let r = 0.;
  for (let i = 0; i < 3; i++) {
    r += h(f32(i)) + h(q.y);
    if (r > 1.) { r += h(q.y) + h(f32(i)); }
  }
  return vec4(r);`);
    expectNoExtraRun(source);
  });

  it('sroa and var-to-let: a call that fills a local of a struct stays in its branch', () => {
    const source = fragment(
      `let p = new P();
  if (q.x > 0.) { p.a = h(q.y); p.b = h(q.x); }
  return vec4(p.a, p.b, 0., 1.);`,
      'class P { a: f32 = 0.; b: f32 = 0.; }',
    );
    expectNoExtraRun(source);
  });

  it('a read of an extern and an equal expression are shared across the call', () => {
    for (const text of texts(
      fragment(
        `const a = k * 2.;
  const b = h(sin(q.x));
  return vec4(a, b, k * 2., sin(q.x));`,
        'declare const k: extern<f32>;',
      ),
    )) {
      expect(count(text, '(k * 2.0)')).toBe(1);
      expect(count(text, 'sin(q.x)')).toBe(1);
    }
  });

  it('writes the example of the proposal', () => {
    const [wgsl, glsl] = texts(
      fragment(
        `const a = place(q);
  return a * sin(q.x);`,
        `@pure declare function project(p: vec2, h: f32): vec4;
function place(p: vec2): vec4 {
  return project(p, sin(p.x));
}`,
      ),
    );
    expect(wgsl).toContain(
      'let _cse0 = sin(q.x);\n  let a = project(q, _cse0);\n  return (a * _cse0);',
    );
    expect(glsl).toContain(
      'float _cse0 = sin(q.x);\n  vec4 a = project(q, _cse0);\n  _ret = (a * _cse0);',
    );
  });

  it('dce: a call whose value nothing uses is dropped', () => {
    for (const text of texts(
      fragment(`h(q.x);
  const unused = h(q.y);
  return vec4(1.);`),
    )) {
      expect(text).not.toContain('h(');
    }
  });

  it('select-composite and hoist-in-place: an arm with a call stays conditional', () => {
    for (const text of texts(fragment('return q.x > 0. ? vec4(h(q.y)) : vec4(1.);'))) {
      expect(text.indexOf('h(q.y)')).toBeGreaterThan(text.indexOf('if ('));
    }
  });

  it('host-sequence: a marked call is not held for the order of the calls', () => {
    for (const text of texts(fragment('return vec4(h(q.x) + h(q.y), h(q.x), 0., 1.);'))) {
      expect(count(text, 'h(q.x)')).toBe(1);
    }
  });

  it('host-sequence: nothing beside a marked call is held in a temporary for its order', () => {
    const source = fragment(
      'return vec4(k * q.x, h(q.y), k, 1.);',
      'declare const k: extern<f32>;',
    );
    for (const text of texts(source)) expect(text).toContain('((k * q.x), _hs0, k, 1.0)');
    for (const text of texts(source.replace('@pure ', ''))) {
      expect(text).not.toContain('((k * q.x), _hs');
    }
  });

  it('licm: a call after a function that discards stays in the loop', () => {
    for (const text of texts(
      fragment(
        `let r = 0.;
  for (let i = 0; i < 100; i++) { const a = kill(q.x); const b = h(q.y) * 2.; r = r * 0.5 + a + b; }
  return vec4(r);`,
        KILL,
      ),
    )) {
      expect(text.indexOf(' h(')).toBe(-1);
      expect(text.indexOf('(h(')).toBeGreaterThan(text.indexOf('for ('));
    }
  });

  it('gvn: a call that follows a discard in its own statement is not moved before it', () => {
    const { module } = take(
      fragment(
        `let y = q.y;
  y += 1.;
  const a = kill(q.x);
  const b = h(y) * 2.;
  const c = h(y) * 2. + 1.;
  return vec4(a, b, c, 1.);`,
        KILL,
      ),
    ).result;
    const body = module.funcs.find((f) => f.name === 'fs')!.body;
    const at = body.findIndex((s) => s.s === 'let' && s.name === 'a');
    const [first, second] = [body[at], body[at + 1]];
    if (first?.s !== 'let' || second?.s !== 'let') throw new Error('expected two lets');
    const beside: Stmt = {
      ...second,
      expr: { op: 'binop', type: second.expr.type, bop: '+', a: first.expr, b: second.expr },
    };
    const joined = [...body.slice(0, at), beside, ...body.slice(at + 2)];
    const out = gvn({
      ...module,
      funcs: module.funcs.map((f) => (f.name === 'fs' ? { ...f, body: joined } : f)),
    });
    expect(out.funcs.find((f) => f.name === 'fs')!.body[at]).toMatchObject({
      s: 'let',
      expr: { a: { fn: 'kill' } },
    });
  });

  it('the inliners: a function that reaches a marked call is not run twice', () => {
    for (const source of [
      fragment('return vec4(g(q.x) + g(q.x));', G),
      fragment('return vec4(g(sin(q.x)));', 'function g(x: f32): f32 { return h(x) + x * x; }'),
    ]) {
      for (const text of texts(source)) expect(count(text, ' h(') + count(text, '(h(')).toBe(1);
      expectNoExtraRun(source);
    }
  });

  it('inline(): the CPU run of the inlined module takes each call once', () => {
    expectNoExtraRun(fragment('return vec4(g(q.x), g(q.y), g(q.x), 1.);', G));
  });
});

describe('a marked call in a loop update (change 0218, "Loop update")', () => {
  const UPDATE = 'i += 1 + i32(h(f32(i)) * 0.)';
  const bodies: readonly (readonly [string, string])[] = [
    ['continue', 'if (q.x > 0.) { continue; } r += 1.;'],
    ['a break before the first update', 'if (q.x > 0.) { break; } r += 1.;'],
    ['a return before the first update', 'if (q.y > 1.) { return vec4(9.); } r += 1.;'],
  ];
  const loop = (update: string, body: string): string => `let r = 0.;
  for (let i = 0; i < 4; ${update}) { ${body} }
  return vec4(r);`;

  it.each(bodies)('with %s', (_what, body) => {
    expectNoExtraRun(fragment(loop(UPDATE, body)), false);
  });

  it.each(bodies)('through a function of the file, with %s', (_what, body) => {
    expectNoExtraRun(fragment(loop('i += 1 + i32(g(f32(i)) * 0.)', body), G), false);
  });

  it('runs an arm of ?: only when the update takes it', () => {
    expectNoExtraRun(
      fragment(loop('i += q.x > 0. ? 1 + i32(h(f32(i)) * 0.) : 2', 'r += 1.;')),
      false,
    );
  });

  it('is still refused for a call with no mark', () => {
    bothRefuse(
      fragment(
        loop('i += 1 + i32(u(f32(i)) * 0.)', 'r += 1.;'),
        'declare function u(x: f32): f32;',
      ),
      'TS8006',
      'A loop update runs "u(f32(i))", and a call that reaches a host function with no "@pure" is ' +
        'not supported yet there. Call it at the end of the body.',
    );
  });
});

describe('the CPU run and the refusals that ask what reaches the host (change 0218)', () => {
  it('gives the same values with the mark and without it', () => {
    const source = fragment(
      `let r = 0.;
  for (let i = 0; i < 3; i++) { r += g(q.y) + h(q.x); }
  return vec4(r, h(q.x), 0., 1.);`,
      G,
    );
    const marked = take(source).result.module;
    const plain = take(source.replace('@pure ', '')).result.module;
    for (const q of INPUTS) expect(runsOf(marked, q).value).toEqual(runsOf(plain, q).value);
  });

  it('keeps TS8052 for a derivative under a branch whose operand holds the call', () => {
    bothRefuse(
      `${HEAD}@fragment
export function fs(p: builtin<"position">): vec4 {
  let r = 0.;
  if (p.x > 3.) { r = dpdx(h(p.x)); }
  return vec4(r);
}
`,
      'TS8052',
      'dpdx() is reached under "p" (@builtin(position)), which WGSL\'s derivative_uniformity rule ' +
        'refuses: it differences neighbouring invocations, and one that did not run has no value ' +
        'to difference against. The compiler could not compute it before the branch: its operand ' +
        'depends on a value the compiler cannot recompute there. Compute the value it ' +
        'differences before the branch, call dpdx() there, and use the result inside.',
    );
  });
});

const BESIDE: readonly (readonly [string, string, string])[] = [
  ['a derivative in the other arm', 'const t = q.x > 0. ? dpdx(q.y) : h(q.x);', 'vec4(t)'],
  ['a vector derivative', 'const t = q.x > 0. ? dpdx(q) : vec2(h(q.x));', 'vec4(t, t)'],
  [
    'a function that adds a derivative and the call',
    'const t = q.x > 0. ? both(q.y) : 1.;',
    'vec4(t)',
  ],
  ['an authored select()', 'const t = select(h(1.), dpdx(q.y), q.x > 0.);', 'vec4(t)'],
  [
    'an implicit-LOD sample',
    'const t = q.x > 0. ? textureSample(tone, smooth, q) : vec4(h(q.y));',
    't',
  ],
];

const BESIDE_DECLS = `declare const tone: texture_2d<f32>;
declare const smooth: sampler;
function both(x: f32): f32 { return dpdx(x) + h(x); }
`;

describe('a marked call beside a derivative keeps both where they belong (change 0218, P2)', () => {
  it.each(BESIDE)('%s', (_what, line, result) => {
    const source = fragment(`${line}\n  return ${result};`, BESIDE_DECLS);
    for (const text of texts(source)) {
      expect(text).not.toMatch(/select\([^;]*\bh\(|\?[^;]*\bh\(/);
      expect(text.search(/(dpd|dFd|fwidth)/)).toBeLessThan(text.search(/if \(/));
    }
  });

  it('branches on a uniform condition too, with the derivative in the arm that asks for it', () => {
    const source = fragment(
      'const t = k > 0. ? dpdx(q.y) : h(q.x);\n  return vec4(t);',
      'declare const k: uniform<f32>;',
    );
    for (const text of texts(source)) {
      expect(text).toContain('if (');
      expect(text).not.toMatch(/select\([^;]*\bh\(|\?[^;]*\bh\(/);
    }
  });

  const UNREACHED =
    'dpdx() is reached in an arm of a ?: whose condition reads "q" (a fragment input at ' +
    "@location(0)), which WGSL's derivative_uniformity rule refuses: it differences " +
    'neighbouring invocations, and one that did not run has no value to difference against. ' +
    'The compiler could not compute it before the ?:: its operand depends on a value the ' +
    'compiler cannot recompute there. Compute the value it differences before the ?:, call ' +
    'dpdx() there, and use the result inside.';

  it.each([
    ['in the arm itself', 'const t = q.x > 0. ? dpdx(h(q.y)) : 1.;', ''],
    [
      'through a function of the file',
      'const t = q.x > 0. ? g(q.y) : 1.;',
      'function g(x: f32): f32 { return dpdx(h(x)); }',
    ],
  ])('keeps TS8052 for a derivative of the call %s', (_what, line, decls) => {
    bothRefuse(fragment(`${line}\n  return vec4(t);`, decls), 'TS8052', UNREACHED);
  });

  const BIG = `declare const k: uniform<f32>;
interface Big { m: array<f32, 8>; k: f32 }
function rdB(s: Big): f32 { let t = 0.; for (let i = 0; i < 8; i++) { t += s.m[i]; } return t; }`;

  const picks = (value: string): string =>
    `function pickW(s: Big, c: f32): f32 { s.m[1] = 1.; return ${value}; }`;

  const UNDER_Q =
    'dpdx() is reached under "q" (a fragment input at @location(0)), which WGSL\'s ' +
    'derivative_uniformity rule refuses: it differences neighbouring invocations, and one that ' +
    'did not run has no value to difference against. The compiler could not compute it before ' +
    'the branch: its operand depends on a value the compiler cannot recompute there. Compute ' +
    'the value it differences before the branch, call dpdx() there, and use the result inside.';

  it.each([
    ['the call in the other arm', picks('c > 0. ? rdB(s) : h(c)'), 'pickW'],
    ['the call around the object', picks('c > 0. ? h(rdB(s)) : 1.'), 'pickW'],
    ['a vector choice', picks('(c > 0. ? vec2(rdB(s)) : vec2(h(c))).x'), 'pickW'],
    [
      'a helper of the helper',
      `${picks('c > 0. ? rdB(s) : h(c)')}
function outer(s: Big, c: f32): f32 { s.m[2] = 1.; return pickW(s, c) + s.m[2]; }`,
      'outer',
    ],
  ])('reads the branch inside a called function too: %s', (_what, helpers, callee) => {
    bothRefuse(
      fragment(
        `  let s: Big = { m: [k, 0., 0., 0., 0., 0., 0., 0.], k: 1. };
  const r = ${callee}(s, q.x);
  let z = 0.;
  if (s.m[0] > 0.) { z = dpdx(h(q.x)); }
  return vec4(r, z, 0., 1.);`,
        `${BIG}\n${helpers}`,
      ),
      'TS8052',
      UNDER_Q,
    );
  });

  it('reads an authored select() with the call in an arm as a branch', () => {
    bothRefuse(fragment('return vec4(select(dpdx(h(q.x)), 1., q.x > 0.));'), 'TS8052', UNREACHED);
  });

  it('keeps the operator for a conditional with no marked call beside a derivative', () => {
    for (const text of texts(
      fragment('const t = q.x > 0. ? dpdx(q.y) : q.x * 2.;\n  return vec4(t);'),
    )) {
      expect(text).not.toContain('if (');
    }
  });
});

describe('what the compiler refuses of a host call it refuses with the mark too (change 0218)', () => {
  const source = `"use typeshade";
@pure declare function hostF(x: f32): f32;
function viaHelper(x: f32): f32 { return hostF(x); }
export function f(x: f32): f32 { return x * viaHelper(x); }
`;
  const { module } = take(source).result;

  it('grad of a function that reaches it', () => {
    expect(() => grad(module, 'f', 'x')).toThrow(/not supported yet/);
    expect(() => grad(module, 'f', ['x'], { mode: 'reverse' })).toThrow(/not supported yet/);
  });

  it('a kernel loop that reaches it', () => {
    const halves = bothHalves(
      `${HEAD}
function viaHelper(x: f32): f32 { return h(x); }
export function render(n: u32, out: array<f32>) {
  for (let i: u32 = 0; i < n; i++) { out[i] = viaHelper(f32(i)); }
}
`,
    );
    const refusal =
      /^This loop is not a kernel: line \d+ calls h\(\), which the host's shader text/;
    const kernel = halves.result.diagnostics.find((d) => d.code === 'TS8070')!;
    expect(kernel.category).toBe('warning');
    expect(kernel.message).toMatch(refusal);
    expect(halves.editorWarnings).toContain(`typeshade TS8070: ${kernel.message}`);
  });

  it('a barrier under its value, which is not proven uniform', () => {
    bothRefuse(
      `${HEAD}declare const data: storage<f32[], "read_write">;
@compute([4])
export function main(id: builtin<"global_invocation_id">) {
  if (h(1.) > 0.) { workgroupBarrier(); }
  data[id.x] = 1.;
}
`,
      'TS8052',
      'workgroupBarrier() is reached under h(…), which this compiler cannot prove uniform, and ' +
        'every invocation of the workgroup has to reach it: one that does not is a workgroup that ' +
        'waits forever. Move it out of the branch, or branch on a value the whole workgroup ' +
        'shares (a uniform, a module const, builtin<"workgroup_id">).',
    );
  });
});
