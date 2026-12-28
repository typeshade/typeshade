// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compile.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { compileModule } from '../../../../core/oracle.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { uninlined } from '../../../../core/testing/keep-helpers.js';

const BASE = `"use typeshade";
type F = (a: f32) => f32;
type F2 = (a: f32, b: f32) => f32;
function f(a: f32): f32 { return a; }
function h(a: f32): f32 { return a; }
class S { k: f32 = 1.; static m(a: f32): f32 { return a; } n(a: f32): f32 { return a * this.k; } }
class V extends S {}
function gen<T>(x: T): T { return x; }
const gs = [f, h];
`;

const program = (decls: string, body: string): string =>
  `${BASE}${decls}
export function run(k: f32): f32 {
  ${body}
}
@fragment export function fs(): vec4 { return vec4(run(2.), 0., 0., 1.); }
`;

const bits = (conditions: readonly string[]): string =>
  `let n = 0.;\n${conditions
    .map((c, i) => `  if (${c}) { n += ${String(2 ** i)}.; }`)
    .join('\n')}\n  return n;`;

function agrees(decls: string, body: string, expected: number) {
  const { result } = bothTake(program(decls, body));
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns['run']!(2), run.name).toBe(expected);
  return result;
}

function holds(decls: string, body: string, conditions: readonly (readonly [string, boolean])[]) {
  const expected = conditions.reduce((n, [, v], i) => n + (v ? 2 ** i : 0), 0);
  return agrees(decls, `${body}\n  ${bits(conditions.map(([c]) => c))}`, expected);
}

const sentence = (op: string, type: string, what: string): string =>
  `Cannot ${op} ${type}: both sides may be ${what}. Comparing two of those is not supported ` +
  `yet (change 0221). Compare with a function declared at the top of the file.`;

const F = '(p1: f32) => f32';
const arrow = (where: string): string =>
  `the arrow function in "${where}", and JavaScript makes a new function each time "${where}" runs`;

function refused(decls: string, body: string, op: string, what: string): void {
  bothRefuse(program(decls, body), 'TS8002', sentence(op, F, what));
}

describe('two functions compare as JavaScript does (change 0221, D1)', () => {
  it('a name, a constant and another function', () => {
    holds('const top = f;', 'const g = f;', [
      ['f === f', true],
      ['g === f', true],
      ['top === f', true],
      ['f === h', false],
      ['g !== f', false],
      ['f !== h', true],
      ['g == f', true],
      ['g != f', false],
    ]);
  });
  it('a value chosen at run time, an element and a field', () => {
    holds(
      'class O { g: F = h; }',
      'const c: F = k > 1. ? f : h; const o = new O(); const t: array<F, 2> = [f, h];',
      [
        ['c === f', true],
        ['c === h', false],
        ['c !== h', true],
        ['o.g === h', true],
        ['t[1] === h', true],
        ['gs[1] === h', true],
        ['(k > 1. ? f : h) === f', true],
        ['c === (k > 1. ? f : h)', true],
        ['c === gs[0]', true],
      ],
    );
  });
  it('a value through ?: with a branch written after it', () => {
    holds('', 'let v: F = f; if (k > 1.) { v = h; }', [
      ['v === h', true],
      ['v === f', false],
    ]);
  });
});

describe('the written function is compared, not the tag (D2)', () => {
  it('two constants of a type that passes more arguments', () => {
    holds('', 'const w1: F2 = f; const w2: F2 = f; const w3: F2 = h;', [
      ['w1 === w2', true],
      ['w1 === w3', false],
      ['w1 === f', true],
      ['w3 === f', false],
    ]);
  });
  it('a static method read through a subclass', () => {
    holds('', 'const s: F = S.m; const v: F = V.m;', [
      ['S.m === V.m', true],
      ['s === v', true],
      ['s === S.m', true],
      ['s === f', false],
    ]);
  });
  it('a generic function, whatever its type arguments are', () => {
    holds('', 'const a: F = gen; const b: (x: i32) => i32 = gen;', [
      ['a === gen', true],
      ['b === gen', true],
      ['gen === gen', true],
      ['gen === f', false],
      ['a === f', false],
    ]);
  });
  it('two values that a widening wraps at run time', () => {
    holds(
      '',
      'const a: F = k > 1. ? f : h; const b: F = k > 3. ? f : h; const x: F2 = a; const y: F2 = b; const z: F2 = a;',
      [
        ['x === y', false],
        ['x === z', true],
        ['x === f', true],
        ['y === f', false],
        ['y === h', true],
        ['x === a', true],
      ],
    );
  });
  it('a parameter in the copy made for one function, and a function handed back', () => {
    holds(
      `function is(p: F): bool { return p === f; }
function same(p: F, q: F): bool { return p === q; }
function give(p: F): F { return p; }`,
      'const c: F = k > 1. ? f : h;',
      [
        ['is(f)', true],
        ['is(h)', false],
        ['is(c)', true],
        ['same(c, f)', true],
        ['same(c, h)', false],
        ['give(h) === h', true],
        ['give(c) === give(f)', true],
      ],
    );
  });
});

describe('a constant keeps its function where its name is declared again', () => {
  it('compares the function the constant was given, not the nearer one', () => {
    holds(
      '',
      'const g = f; let inner = false; let other = false; if (k > 0.) { const f = (x: f32) => x; inner = g === f; } if (k > 0.) { const f = h; other = g === f; }',
      [
        ['inner', false],
        ['other', false],
        ['g === f', true],
      ],
    );
  });
});

describe('a function that a body makes (D3)', () => {
  const make = 'function make(): F { return (a) => a * 2.; }';
  it('is refused where both sides may hold it', () => {
    refused(make, 'return f32(make() === make());', '===', arrow('make'));
    refused(
      make,
      'const s: F = k > 1. ? f : h; return f32(s !== (k > 1. ? h : f));',
      '!==',
      arrow('make'),
    );
    refused('', 'const a = (x: f32) => x; return f32(a == a);', '==', arrow('run'));
    refused(
      '',
      'function t(a: f32): f32 { return a * k; } return f32(t != t);',
      '!=',
      'the function "t" in "run", and JavaScript makes a new function each time "run" runs',
    );
  });
  it('is taken where one side cannot hold it', () => {
    holds(make, 'const c: F = k > 1. ? f : h; const a = (x: f32) => x; const b = (x: f32) => x;', [
      ['make() === f', false],
      ['c === f', true],
      ['a === f', false],
      ['a === b', false],
    ]);
  });
  it('is not made by a body where the program makes it once', () => {
    holds(
      `const top: F = (a) => a;
class T { static s: F = (a) => a; }
namespace N { export function p(a: f32): f32 { return a; } }`,
      'const c: F = k > 1. ? top : T.s;',
      [
        ['c === top', true],
        ['c === T.s', false],
        ['N.p === N.p', true],
        ['N.p === top', false],
        ['c === c', true],
      ],
    );
  });
  it('a method read from an object holds its object', () => {
    holds('', 'const o = new S();', [
      ['o.n === f', false],
      ['o.n !== S.m', true],
    ]);
    refused(
      '',
      'const o = new S(); const p = new S(); return f32(o.n === p.n);',
      '===',
      'the method "n" read from an object, and a method value holds its object',
    );
  });
  it('an arrow function in a field is made for each object', () => {
    refused(
      'class O { g: F = (x: f32) => x; }',
      'const o = new O(); const p = new O(); return f32(o.g === p.g);',
      '===',
      'the arrow function in "O", and JavaScript makes a new function each time a "O" is made',
    );
  });
});

describe('an optional function follows Rule 7.10 (D4)', () => {
  it('is equal to no function where it is absent', () => {
    holds(
      '',
      'const o: F | undefined = k > 1. ? f : undefined; const e: F | undefined = k > 3. ? f : undefined;',
      [
        ['o === f', true],
        ['e === f', false],
        ['e !== f', true],
        ['o === e', false],
        ['e === e', true],
        ['o === undefined', false],
        ['e === undefined', true],
      ],
    );
  });
  it('tells null from undefined with === and not with ==', () => {
    holds(
      `function strict(p: F | undefined, q: F | null): bool { return p === q; }
function loose(p: F | undefined, q: F | null): bool { return p == q; }`,
      '',
      [
        ['strict(undefined, null)', false],
        ['loose(undefined, null)', true],
        ['strict(f, f)', true],
        ['loose(f, h)', false],
      ],
    );
  });
});

describe('a side that runs code beside an optional function', () => {
  const decls = `function give(p: F): F { return p; }
function mk(k: f32): F | undefined { if (k > 1.) { return f; } return undefined; }
class O { g: F | undefined; }`;
  it('is compared by the members of the program that is compiled', () => {
    for (const other of ['h', 'S.m']) {
      holds(
        decls,
        `let v: F | undefined = k > 1. ? f : undefined; const c: F = k > 3. ? ${other} : f;
  const o = new O(); o.g = mk(k);`,
        [
          ['give(f) != v', false],
          ['v != give(f)', false],
          ['give(c) === v', true],
          [`give(${other}) === v`, false],
          ['o.g === give(f)', true],
          ['give(f) !== o.g', false],
          [`mk(k) === ${other}`, false],
        ],
      );
    }
  });
  it('is compared after the place was cleared and filled again', () => {
    holds(decls, 'let v: F | undefined = f; const before = v === f; v = undefined; v = h;', [
      ['before', true],
      ['v === h', true],
      ['v === f', false],
      ['v !== undefined', true],
    ]);
  });
});

describe('a call that writes beside an optional function', () => {
  const writes = `let v: F | undefined = f;
  const wv = (): F | undefined => { v = h; return f; };`;
  it('runs after the side written before it, and before the side written after it', () => {
    holds('', `${writes} const before = v === wv(); v = f; const after = wv() === v;`, [
      ['before', true],
      ['after', false],
    ]);
  });
  it('keeps === apart from == where both sides are absent', () => {
    holds(
      '',
      `let v: F | undefined = f; const u: F | null = k > 9. ? f : null;
  const wv = (): F | undefined => { v = undefined; return undefined; };
  const strict = wv() === u; const loose = wv() == u;`,
      [
        ['strict', false],
        ['loose', true],
      ],
    );
  });
  it('is taken in a loop condition where the other side names a function', () => {
    agrees(
      'class O { n: f32 = 0.; }',
      `const c: F = f; const w = (): F | undefined => f; let n = 0.;
  for (let i: i32 = 0; i < 3 && (c === w()); i += 1) { n += 1.; }
  return n;`,
      3,
    );
  });
});

describe('a constant does not compare what the program may write', () => {
  it('is refused for a static field that is written', () => {
    bothRefuse(
      program(
        'class K { static g: F = f; static c: bool = K.g === h; }',
        'K.g = h; return f32(K.c);',
      ),
      'TS8035',
      'Static field "K.g" holds a function and the program writes it, so it is a variable of the ' +
        'module, and a module variable that holds a function is not supported yet.',
    );
  });
  it('is refused for a let, which cannot hold a function at the top of a file', () => {
    bothRefuse(program('let w = f; const C = w === h;', 'return f32(C);'), 'TS8022', [
      'Unknown identifier "f".',
      'Unknown identifier "w".',
      'Unknown identifier "h".',
    ]);
  });
});

describe('the shader', () => {
  const source = program(
    '',
    'const c: F = k > 1. ? f : h; return f32(c === f) + f32(f === h) + c(1.);',
  );
  it('a comparison of two known functions is a constant, and one with a value reads the tag', () => {
    const wgsl = uninlined(() => compile(source)).wgsl!;
    expect(wgsl).toContain('(c.tag == 0u)');
    expect(wgsl).toContain('f32(false)');
    expect(wgsl).not.toContain('written_of');
  });
  it('a function that a program only compares with adds no case to the switch of a call', () => {
    const compared = program('', 'const c: F = k > 1. ? f : h; return f32(c === S.m) + c(1.);');
    const without = program('', 'const c: F = k > 1. ? f : h; return f32(false) + c(1.);');
    const cases = (s: string): number => uninlined(() => compile(s)).wgsl!.split('case ').length;
    expect(cases(compared)).toBe(cases(without));
    bothTake(compared);
  });
  it('a side that runs code runs it once, and the operands run in order', () => {
    agrees(
      `function pick(n: f32): F { return n > 0. ? f : h; }`,
      'let n = 0.; const inc = (): F => { n += 1.; return f; }; const e = inc() === inc(); const d = pick(k) === S.m; return n + 10. * f32(e) + 100. * f32(d);',
      12,
    );
  });
});

describe('a const that holds an arrow function names that function (D3)', () => {
  it('is taken against another one, written with a type or with as', () => {
    holds(
      '',
      `const a: F = (x) => x; const b: F = (x) => x; const c = a;
  const d: F = function (x) { return x; }; const e: F = function (x) { return x; };
  const w: F2 = (x) => x; const y: F2 = (x) => x;
  const p = ((x: f32) => x) as F; const q: F = ((x: f32) => x);`,
      [
        ['a === b', false],
        ['c === b', false],
        ['c !== f', true],
        ['d === e', false],
        ['w === y', false],
        ['p === q', false],
        ['p !== a', true],
      ],
    );
  });
  it('is refused against itself and against a value that may be it', () => {
    refused('', 'const a: F = (x) => x; const c = a; return f32(a === c);', '===', arrow('run'));
    refused(
      'function give(p: F): F { return p; }',
      'const a: F = (x) => x; return f32(a === give(a));',
      '===',
      arrow('run'),
    );
  });
});

describe('this.m in a static method names the static method of the class that runs', () => {
  const m = 'static m(a: f32): f32 { return a; }';
  it('is the method of the class the copy is made for', () => {
    holds(
      `class A { ${m}
  static t(): f32 { return f32(this.m === A.m); }
  static u(): f32 { const g = (): bool => A.m === this.m; return f32(g()); }
  static v(): f32 { return f32(this.m === this.m && this.m !== f); } }
class B extends A {}
class C extends A { ${m} }
class D extends C {}`,
      '',
      [
        ['A.t() === 1.', true],
        ['B.t() === 1.', true],
        ['C.t() === 1.', false],
        ['D.t() === 1.', false],
        ['B.u() === 1.', true],
        ['C.u() === 1.', false],
        ['C.v() === 1.', true],
      ],
    );
  });
  it('is the function of a static field', () => {
    holds(
      `class A { static m: F = f; static t(): f32 { return f32(this.m === f); } }
class B extends A { static m: F = h; }`,
      '',
      [
        ['A.t() === 1.', true],
        ['B.t() === 1.', false],
      ],
    );
  });
});

describe('a comparison in a module constant or a static field is a constant', () => {
  it('compares the functions that are written there', () => {
    holds(
      `const g = f;
const top: F = (a) => a;
namespace N { export function p(a: f32): f32 { return a; } }
const C1 = f === h;
const C2 = g === f;
const C3 = top === top;
const C4 = N.p !== N.p;
const C5 = S.m === V.m;
const C6 = gen == gen;
class K { static c: bool = f === h; static d = f !== h; }`,
      '',
      [
        ['C1', false],
        ['C2', true],
        ['C3', true],
        ['C4', false],
        ['C5', true],
        ['C6', true],
        ['K.c', false],
        ['K.d', true],
      ],
    );
  });
  it('stays refused where a side is not a function that is written there', () => {
    const unknown = 'Unknown identifier "f".';
    bothRefuse(program('const C = f === 1.;', 'return f32(C);'), 'TS8022', unknown);
    bothRefuse(program('const C = gs[0] === f;', 'return f32(C);'), 'TS8022', [
      'Unknown identifier "gs".',
      unknown,
    ]);
  });
});

describe('a name under another name', () => {
  it('is the same function when a file imports it', () => {
    const lib = `"use typeshade";
export function f(a: f32): f32 { return a; }
export const k: f32 = 1.;`;
    const main = `"use typeshade";
import { f as first, f } from "./lib.shade";
export function t(x: f32): f32 { return f32(first === f) + x; }
@fragment export function fs(): vec4 { return vec4(t(1.), 0., 0., 1.); }`;
    const readDocument = (uri: string): string | undefined =>
      uri.includes('lib.shade') ? lib : undefined;
    const { result } = bothTake(main, {
      fileName: '/app/main.shade.ts',
      compile: { readDocument },
    });
    expect(compileModule(result.module).fns['t']!(1)).toBe(2);
  });
});

describe('what stays refused', () => {
  it('a function compared with a number', () => {
    bothRefuse(program('', 'return f32(f === k);'), 'TS8003', [
      'Type mismatch: cannot compare (p1: f32) => f32 and f32. Types must match.',
    ]);
  });
});
