// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileTsSource } from '../source-file.js';

const head = `"use typeshade";
let calls: i32 = 0;
function twice(a: f32): f32 { return a * 2.; }
function half(a: f32): f32 { return a / 2.; }
function next(): (a: f32) => f32 { calls = calls + 1; return twice; }
function flip(): boolean { calls = calls + 1; return true; }
function flop(): boolean { calls = calls + 1; return false; }
`;

const program = (body: string): string =>
  `${head}function go(pick: boolean): vec4 {
  const xs: array<f32, 3> = [1., 2., 3.];
${body}
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return go(uv.x > 0.5); }
`;

const UV: number[][] = [[0.75, 0.25]];

function functionsOf(text: string): Map<string, string> {
  const out = new Map<string, string>();
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const header = /^(?:fn |[A-Za-z_][\w[\]]* )(\w+)\(.*\{$/.exec(lines[i]!);
    if (header === null) continue;
    const end = lines.indexOf('}', i);
    out.set(header[1]!, lines.slice(i + 1, end).join('\n'));
    i = end;
  }
  return out;
}

function targets(result: ReturnType<typeof bothTake>['result']): [string, Map<string, string>][] {
  return [
    ['WGSL', functionsOf(result.wgsl!)],
    ['GLSL', functionsOf(result.glsl!.fragment!)],
  ];
}

const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;

const isLoop = (name: string): boolean => name.startsWith('array_map');

const loopCallers = (functions: Map<string, string>): string[] =>
  [...functions]
    .filter(([name, body]) => !isLoop(name) && /\barray_map\w*\(/.test(body))
    .map(([name]) => name);

describe('a callback argument is evaluated once, before the method runs (Rule 7.9)', () => {
  it('xs.map(next()) calls next once, on the CPU oracle, in WGSL and in GLSL', () => {
    const { result } = bothTake(
      program(`  const ys = xs.map(next());
  return vec4(f32(calls), ys[0], ys[1], ys[2]);`),
    );
    expect(result.eval('fs', UV)).toEqual([1, 2, 4, 6]);
    expect(compileModuleJs(result.module).fns['fs']!(...UV)).toEqual([1, 2, 4, 6]);
    const nextCall = /\bnext(?:_into)?\(/g;
    for (const [target, functions] of targets(result)) {
      const callers = [...functions]
        .filter(([name, body]) => !name.startsWith('next') && count(body, nextCall) > 0)
        .map(([name, body]) => [name, count(body, nextCall)]);
      expect(callers, target).toEqual(loopCallers(functions).map((name) => [name, 1]));
    }
  });

  it('xs.map(pick ? f : g) reads pick once, ahead of the loop, on every target', () => {
    const { result } = bothTake(
      program(`  const ys = xs.map(pick ? twice : half);
  return vec4(ys[0], ys[1], ys[2], 1.);`),
    );
    expect(result.eval('fs', UV)).toEqual([2, 4, 6, 1]);
    for (const [target, functions] of targets(result)) {
      const loops = [...functions].filter(([name]) => isLoop(name));
      expect(loops.length, target).toBeGreaterThan(0);
      for (const [name, body] of loops) expect(body, `${target} ${name}`).not.toMatch(/pick\b/);
      expect(loopCallers(functions).length, target).toBe(1);
    }
  });

  it('xs.map(flip() ? f : g) calls the condition once on the CPU oracle', () => {
    const { result } = bothTake(
      program(`  const ys = xs.map(flip() ? twice : half);
  return vec4(f32(calls), ys[0], ys[1], ys[2]);`),
    );
    expect(result.eval('fs', UV)).toEqual([1, 2, 4, 6]);
    expect(compileModuleJs(result.module).fns['fs']!(...UV)).toEqual([1, 2, 4, 6]);
  });

  it('a choice with a function written in an arm runs each condition and value once, where TypeScript runs it', () => {
    const cases: [string, number[]][] = [
      ['flip() ? (v: f32) => v + 1. : flip() ? (v: f32) => v * 3. : half', [1, 2, 3, 4]],
      ['flop() ? (v: f32) => v + 1. : flip() ? (v: f32) => v * 3. : half', [2, 3, 6, 9]],
      ['flop() ? (v: f32) => v + 1. : flop() ? (v: f32) => v * 3. : half', [2, 0.5, 1, 1.5]],
      ['flip() ? (v: f32) => v + 1. : next()', [1, 2, 3, 4]],
      ['flop() ? (v: f32) => v + 1. : next()', [2, 2, 4, 6]],
    ];
    for (const [callback, expected] of cases) {
      const { result } = bothTake(
        program(`  const ys = xs.map(${callback});
  return vec4(f32(calls), ys[0], ys[1], ys[2]);`),
      );
      expect(result.eval('fs', UV), callback).toEqual(expected);
      expect(compileModuleJs(result.module).fns['fs']!(...UV), callback).toEqual(expected);
    }
  });

  it('xs.map(table[k]) gives table[k] the type it has in table[k](x), with k typed by its use', () => {
    const source = program(`  const table: array<(a: f32) => f32, 2> = [twice, half];
  let k = 0;
  k = k + 1;
  const ys = xs.map(table[k]);
  return vec4(ys[0], table[k](1.), 0., 1.);`);
    expect(bothTake(source).result.eval('fs', UV)).toEqual([0.5, 0.5, 0, 1]);
    const { expressions } = compileTsSource(source);
    const typesAt = (text: string): string[] => {
      const start = source.indexOf(text);
      return expressions
        .filter((e) => e.start === start && e.length === 'table[k]'.length)
        .map((e) => JSON.stringify(e.type));
    };
    const called = typesAt('table[k](1.)');
    expect(called).toHaveLength(1);
    expect(typesAt('table[k]);')).toEqual(called);
  });

  it('a callee it declines leaves no diagnostic from its trial lowering', () => {
    const sentence =
      '"f" of "xs.map" takes a function, and "b.w" is no form it reads one from: hand over a ' +
      'name, an arrow function written there, a function value that a variable, a field, an ' +
      'element or a call holds, or a choice among those.';
    const halves = bothHalves(`${head}class Box { v: f32; constructor(v: f32) { this.v = v; } }
function go(): f32 {
  const b = new Box(1.);
  const xs: array<f32, 3> = [1., 2., 3.];
  const ys = xs.map(b.w);
  return ys[0];
}
@fragment export function fs(): vec4 { return vec4(go(), 0., 0., 1.); }
`);
    expect(halves.result.diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual([
      `TS8099: ${sentence}`,
    ]);
    expect(halves.editor).toContain(`typeshade TS8099: ${sentence}`);
  });

  it('pins the emitted shape of xs.map(next()): one call ahead of the loop, its value handed in', () => {
    const { result } = bothTake(
      program(`  const ys = xs.map(next());
  return vec4(f32(calls), ys[0], ys[1], ys[2]);`),
    );
    expect(result.wgsl).toContain(
      '  var _seq0: _fn_f32_f32_;\n  next_into(&_seq0);\n  var ys: array<f32, 3> = array_map_go_f(&xs, &_seq0);',
    );
    expect(result.wgsl).toContain(
      'fn array_map_go_f(xs: ptr<function, array<f32, 3>>, callback: ptr<function, _fn_f32_f32_>) -> array<f32, 3> {',
    );
    expect(result.glsl!.fragment).toContain(
      '  go_seq0 = next();\n  float[3] ys = array_map_go_f_go_xs_go_seq0();',
    );
    expect(result.glsl!.fragment.match(/= next\(\);/g)).toHaveLength(1);
  });

  it('a choice whose arm takes more arguments than the method hands says so', () => {
    const halves = bothHalves(
      program(`  const ys = xs.map(pick ? (a: f32, b: i32, d: array<f32, 3>, e: f32): f32 => a : twice);
  return vec4(ys[0], ys[1], ys[2], 1.);`),
    );
    const sentence =
      'TS8019: "f" of "xs.map" hands its function at most 3 arguments, and this function takes 4.';
    expect(halves.result.diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual([sentence]);
    expect(halves.editor).toContain(`typeshade ${sentence}`);
  });

  const arityHead = `"use typeshade";
function g4(a: f32, i: i32, q: array<f32, 3>, e: f32): f32 { return a; }
function m4(): (a: f32, i: i32, q: array<f32, 3>, e: f32) => f32 { return g4; }
function g5(s: f32, a: f32, i: i32, q: array<f32, 3>, e: f32): f32 { return s; }
function m5(): (s: f32, a: f32, i: i32, q: array<f32, 3>, e: f32) => f32 { return g5; }
function r4(s: f32, a: f32, i: i32, q: array<f32, 3>): f32 { return s + a + f32(i); }
function n4(): (s: f32, a: f32, i: i32, q: array<f32, 3>) => f32 { return r4; }
`;
  const arityProgram = (body: string): string =>
    `${arityHead}@fragment export function fs(): vec4 {
  const xs: array<f32, 3> = [1., 2., 3.];
${body}
}
`;

  function refusedOnce(source: string, sentence: string): void {
    const halves = bothHalves(source);
    expect(halves.result.diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual([sentence]);
    expect(halves.editor).toContain(`typeshade ${sentence}`);
  }

  it('a held value that takes more arguments than map hands says so', () => {
    refusedOnce(
      arityProgram(`  const ys = xs.map(m4());
  return vec4(ys[0], 0., 0., 1.);`),
      'TS8019: "f" of "xs.map" hands its function at most 3 arguments, and this function takes 4.',
    );
  });

  it('reduce hands its function at most 4 arguments, the running value first', () => {
    refusedOnce(
      arityProgram(`  const r = xs.reduce(m5(), 0.);
  return vec4(r, 0., 0., 1.);`),
      'TS8019: "f" of "xs.reduce" hands its function at most 4 arguments, and this function takes 5.',
    );
    const { result } = bothTake(
      arityProgram(`  const r = xs.reduce(n4(), 0.);
  return vec4(r, 0., 0., 1.);`),
    );
    expect(result.eval('fs', [])).toEqual([9, 0, 0, 1]);
  });
});

describe('a held member takes the first arguments its function value is handed (Rule 8.18)', () => {
  const members = `"use typeshade";
function g2(a: f32): f32 { return a + 1.; }
function g0(): f32 { return 7.; }
function one(a: f32, b?: i32): f32 { return a + f32(b ?? i32(0)); }
function opt(a: f32, b: i32 = i32(2)): f32 { return a * f32(b); }
function go(pick: boolean): vec4 {
  const xs: array<f32, 3> = [1., 2., 3.];
`;
  const mapped = (body: string): string =>
    `${members}${body}
  return vec4(ys[0], ys[1], ys[2], 1.);
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return go(uv.x > 0.5); }
`;
  const held = (init: string): string =>
    mapped(`  const f: (a: f32, b?: i32) => f32 = ${init};
  const ys = xs.map(f);`);

  const cases: [string, string, number[]][] = [
    ['a member that takes fewer arguments than the signature', 'g2', [2, 3, 4, 1]],
    ['a member that takes no argument', 'g0', [7, 7, 7, 1]],
    ['a member that takes exactly the signature length', 'one', [1, 3, 5, 1]],
    ['a member whose default parameter the signature makes optional', 'opt', [0, 2, 6, 1]],
    ['a choice of members of different lengths', 'pick ? g2 : one', [2, 3, 4, 1]],
  ];
  for (const [label, init, expected] of cases) {
    it(`${label}: xs.map(f) with f = ${init}`, () => {
      expect(bothTake(held(init)).result.eval('fs', UV)).toEqual(expected);
    });
  }

  it('a written choice of functions of different lengths is no form map reads', () => {
    bothRefuse(
      mapped('  const ys = xs.map(pick ? one : g2);'),
      'TS8099',
      '"f" of "xs.map" takes a function, and "pick ? one : g2" is no form it reads one from: ' +
        'hand over a name, an arrow function written there, a function value that a variable, ' +
        'a field, an element or a call holds, or a choice among those.',
    );
  });
});

describe('a held callback that may need more arguments than the method passes is refused', () => {
  const restProgram = (body: string): string => `"use typeshade";
let total: f32 = 0.;
function v1(a: f32): void { total += a; }
function v2(a: f32, b: f32): void { total += a * b; }
function e1(a: f32): f32 { return a; }
function e2(a: f32, b: f32): f32 { return a * b; }
function b1(a: f32): boolean { return a > 1.; }
function b2(a: f32, b: f32): boolean { return a > b; }
function r1(acc: f32, a: f32): f32 { return acc + a; }
function r2(acc: f32, a: f32, b: f32): f32 { return acc + a * b; }
export function t(ii: i32): f32 {
  const xs: array<f32, 3> = [1., 3., 2.];
  ${body}
}
`;
  const needs = (name: string, passed: number, required: number): string =>
    `This call passes ${String(passed)} argument(s), and the value it calls may hold "${name}", ` +
    `which needs ${String(required)}. A rest parameter fixes no count, and a shader has no ` +
    `undefined to fill the rest: pass every argument that a function held under the type needs.`;
  const cases: [string, string, string, number, number][] = [
    [
      'forEach, a choice',
      'const h: (a: f32, ...r: f32[]) => void = ii > 0 ? v1 : v2; xs.forEach(h); return total;',
      'v2',
      1,
      2,
    ],
    [
      'forEach, one function',
      'const h: (a: f32, ...r: f32[]) => void = v2; xs.forEach(h); return total;',
      'v2',
      1,
      2,
    ],
    [
      'map, a choice',
      'const h: (a: f32, ...r: f32[]) => f32 = ii > 0 ? e1 : e2; return xs.map(h)[0];',
      'e2',
      1,
      2,
    ],
    [
      'map, one function',
      'const h: (a: f32, ...r: f32[]) => f32 = e2; return xs.map(h)[0];',
      'e2',
      1,
      2,
    ],
    [
      'some, a choice',
      'const h: (a: f32, ...r: f32[]) => boolean = ii > 0 ? b1 : b2; return xs.some(h) ? 1. : 0.;',
      'b2',
      1,
      2,
    ],
    [
      'every, a choice',
      'const h: (a: f32, ...r: f32[]) => boolean = ii > 0 ? b1 : b2; return xs.every(h) ? 1. : 0.;',
      'b2',
      1,
      2,
    ],
    [
      'findIndex, a choice',
      'const h: (a: f32, ...r: f32[]) => boolean = ii > 0 ? b1 : b2; return f32(xs.findIndex(h));',
      'b2',
      1,
      2,
    ],
    [
      'findIndex, one function',
      'const h: (a: f32, ...r: f32[]) => boolean = b2; return f32(xs.findIndex(h));',
      'b2',
      1,
      2,
    ],
    [
      'reduce, a choice',
      'const h: (acc: f32, a: f32, ...r: f32[]) => f32 = ii > 0 ? r1 : r2; return xs.reduce(h, 0.);',
      'r2',
      2,
      3,
    ],
    [
      'reduce, one function',
      'const h: (acc: f32, a: f32, ...r: f32[]) => f32 = r2; return xs.reduce(h, 0.);',
      'r2',
      2,
      3,
    ],
  ];
  for (const [label, body, name, passed, required] of cases) {
    it(label, () => {
      bothRefuse(restProgram(body), 'TS8019', needs(name, passed, required));
    });
  }
});

describe('a held callback that writes its object parameter is refused', () => {
  const objectProgram = (kind: 'class' | 'struct', body: string): string => `"use typeshade";
${kind === 'class' ? 'class C { x: f32 = 0.; }' : 'interface C { x: f32 }'}
function keep(c: C): void { }
function bump(c: C): void { c.x += 10.; }
function bump2(c: C): void { c.x += 20.; }
function grow(c: C): f32 { c.x += 10.; return c.x; }
export function t(ii: i32): f32 {
  const cs: array<C, 2> = ${kind === 'class' ? '[new C(), new C()]' : '[{ x: 0. }, { x: 1. }]'};
  ${body}
}
`;
  const writes = (name: string, type: string): string =>
    `"${name}" writes its parameter "c", the caller's object (c: ${type}), and ` +
    `"callback_arg_0" is a parameter that holds a copy of its caller's value, which this ` +
    `function cannot hand on as a place. Copy it into a let.`;
  const cases: [string, 'class' | 'struct', string, string][] = [
    [
      'forEach of a held function, a class',
      'class',
      'const q: (c: C) => void = bump; cs.forEach(q); return cs[0].x;',
      'bump',
    ],
    [
      'forEach of a held function, a struct',
      'struct',
      'const q: (c: C) => void = bump; cs.forEach(q); return cs[0].x;',
      'bump',
    ],
    [
      'map of a held function, a class',
      'class',
      'const q: (c: C) => f32 = grow; return cs.map(q)[0];',
      'grow',
    ],
    [
      'map of a held function, a struct',
      'struct',
      'const q: (c: C) => f32 = grow; return cs.map(q)[0];',
      'grow',
    ],
    [
      'forEach of a held choice, a class',
      'class',
      'const q: (c: C) => void = ii > 0 ? bump : bump2; cs.forEach(q); return cs[0].x;',
      'bump',
    ],
    [
      'forEach of a held choice, a struct',
      'struct',
      'const q: (c: C) => void = ii > 0 ? bump : bump2; cs.forEach(q); return cs[0].x;',
      'bump',
    ],
    [
      'forEach of a held choice whose second member writes',
      'class',
      'const q: (c: C) => void = ii > 0 ? keep : bump; cs.forEach(q); return cs[0].x;',
      'bump',
    ],
    [
      'forEach of a written choice, a class',
      'class',
      'cs.forEach(ii > 0 ? bump : bump2); return cs[0].x;',
      'bump',
    ],
    [
      'forEach of a written choice, a struct',
      'struct',
      'cs.forEach(ii > 0 ? bump : bump2); return cs[0].x;',
      'bump',
    ],
    [
      'forEach of a written choice that holds a held function',
      'class',
      'const q: (c: C) => void = bump; cs.forEach(ii > 0 ? q : keep); return cs[0].x;',
      'bump',
    ],
  ];
  for (const [label, kind, body, name] of cases) {
    it(label, () => {
      bothRefuse(objectProgram(kind, body), 'TS8073', writes(name, 'C'));
    });
  }

  describe('when the member that writes sorts after the first member', () => {
    const laterProgram = (body: string): string => `"use typeshade";
class C { x: f32 = 0.; }
let total: f32 = 0.;
function kV(c: C): void { total += c.x; }
function wV(c: C): void { c.x += 1.; }
function kE(c: C): f32 { return c.x; }
function wE(c: C): f32 { c.x += 1.; return c.x; }
function kB(c: C): boolean { return c.x > 1.; }
function wB(c: C): boolean { c.x += 1.; return c.x > 1.; }
function kR(acc: f32, c: C): f32 { return acc + c.x; }
function wR(acc: f32, c: C): f32 { c.x += 1.; return acc + c.x; }
export function t(ii: i32): f32 {
  const cs: array<C, 2> = [new C(), new C()];
  ${body}
}
`;
    const writesLater = (name: string, slot: number): string =>
      `"${name}" writes its parameter "c", the caller's object (c: C), and ` +
      `"callback_arg_${String(slot)}" is a parameter that holds a copy of its caller's value, ` +
      `which this function cannot hand on as a place. Copy it into a let.`;
    const methods: [string, string, string, string, number][] = [
      ['forEach', 'void', 'V', 'cs.forEach(CB); return total;', 0],
      ['map', 'f32', 'E', 'return cs.map(CB)[0];', 0],
      ['reduce', 'f32', 'R', 'return cs.reduce(CB, 0.);', 1],
      ['some', 'boolean', 'B', 'return select(0., 1., cs.some(CB));', 0],
      ['every', 'boolean', 'B', 'return select(0., 1., cs.every(CB));', 0],
      ['findIndex', 'boolean', 'B', 'return f32(cs.findIndex(CB));', 0],
    ];
    for (const [method, ret, suffix, call, slot] of methods) {
      const params = method === 'reduce' ? '(acc: f32, c: C)' : '(c: C)';
      const type = `${params} => ${ret}`;
      const keep = `k${suffix}`;
      const write = `w${suffix}`;
      const choices: [string, string][] = [
        [
          'a held choice',
          `const h: ${type} = ii > 0 ? ${keep} : ${write}; ${call.replace('CB', 'h')}`,
        ],
        ['a written choice', call.replace('CB', `ii > 0 ? ${write} : ${keep}`)],
        [
          'a written choice that holds a held function',
          `const h: ${type} = ${write}; ${call.replace('CB', `ii > 0 ? ${keep} : h`)}`,
        ],
      ];
      for (const [label, body] of choices) {
        it(`${method}, ${label}`, () => {
          bothRefuse(laterProgram(body), 'TS8073', writesLater(write, slot));
        });
      }
    }
  });

  it('a held callback that only reads its object parameter still runs', () => {
    bothTake(
      objectProgram('class', 'const q: (c: C) => void = keep; cs.forEach(q); return cs[0].x;'),
    );
  });
});

describe('a method handed as a function', () => {
  it('says what its call refuses, though the argument is read more than once', () => {
    bothRefuse(
      `"use typeshade";
class A { static go(n: i32): i32 { return n; } }
function run(f: (n: f32) => f32): f32 { return f(1.); }
export function t(): f32 { return run(A.go); }
`,
      'TS8003',
      'Argument 1 of "A.go" type mismatch.',
    );
  });
});
