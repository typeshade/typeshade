// Verifies: Rule 6.12, Rule 7.9

import { describe, expect, it } from 'bun:test';
import { inline, obfuscate } from '../../emit-prod.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { lowerForGlsl } from '../backends/glsl/lowering.js';
import { wgslBackend } from '../backends/wgsl.js';
import { lowerWithEntries } from '../emit.js';
import type { ModuleDecl } from '../ir/index.js';
import { compileModule } from '../oracle.js';
import { optimize } from './opt/optimize.js';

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

const times = (calls: readonly number[], x: number): number =>
  calls.filter((c) => Math.abs(c - x) < 1e-6).length;

function expectNoExtraRun(source: string, unmarkedCompiles = true): void {
  const marked = take(source).result;
  const plain = unmarkedCompiles ? take(source.replace('@pure ', '')).result : marked;
  for (const [target, lowered] of lowerings(marked.module)) {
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

const G = 'function g(x: f32): f32 { return h(x) * 2.; }';

const CONDITIONAL: readonly (readonly [string, (call: string) => string])[] = [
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
    'after a discard',
    (c) => `if (q.x > 0.) { discard; }
  return vec4(${c} + ${c});`,
  ],
];

describe('a marked call never runs where the program does not run it (change 0218, P2)', () => {
  it.each(CONDITIONAL)('%s', (_what, body) => {
    expectNoExtraRun(fragment(body('h(q.y)')));
  });

  it.each(CONDITIONAL)('%s, through a function of the file', (_what, body) => {
    expectNoExtraRun(fragment(body('g(q.y)'), G));
  });
});

describe('each pass that moves code keeps a marked call where it runs (change 0218, P2)', () => {
  it('cse: two equal calls in two branches stay in them', () => {
    for (const text of texts(fragment(CONDITIONAL[0]![1]('h(q.y)')))) {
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

  it('cse: two equal calls share one value', () => {
    for (const text of texts(fragment('return vec4(h(q.y) + h(q.y));'))) {
      expect(count(text, 'h(q.y)')).toBe(1);
    }
  });

  it('licm: a call stays in a loop that can run zero times', () => {
    for (const text of texts(fragment(CONDITIONAL[1]![1]('h(q.y)')))) {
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
