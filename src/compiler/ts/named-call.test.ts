// Verifies: Rule 6.10, Rule 8.8
import { ModuleKind } from 'typescript/sync';
import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { withSharedApi } from './program/session.js';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const program = (body: string): string => `"use typeshade";\n${body}\n`;

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
      },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  const vec2 = (x: number, y: number): { x: number; y: number } => ({ x, y });
  new Function('exports', 'f32', 'vec2', js)(exports, Math.fround, vec2);
  return exports['f']!();
}

const VECTOR = 'let v = vec2(1., 2.); const a = mk(v); a.x = 5.; return a.x + v.x;';
const SAME = 'function mk(p: vec2): vec2 { return p; }';
const NEW = 'function mk(p: vec2): vec2 { return vec2(p.x, 9.); }';
const inside = (space: string, call = 'N.f()'): string =>
  `${space}\nexport function f(): f32 { return ${call}; }`;
const P = 'class P { x: f32 = 1.; }';
const OBJECT = 'const v = new P(); const a = mk(v); a.x = 5.; return a.x + v.x;';

const COMPONENT =
  '"a" is a const, and a write to a component of it changes it. Declare it with let to write it.';

const calledObject = (call: string): string =>
  `"a" would name an object that "${call}" gives back, which may already have a name, and the ` +
  `function writes an object after that. One object under two names is not supported yet ` +
  `(change 0142, stage 2). Read what you need from the call first, or write through the name ` +
  `that holds the object.`;

const MAPPED =
  'const ps: array<P, 2> = [new P(), new P()]; const a = m(ps); a[0].x = 5.; return a[0].x + ps[0].x;';
const MAPS = 'function m(ps: array<P, 2>): array<P, 2>';

const M = 'namespace M { export class P { x: f32 = 1.; } }';
const mapped = (type: string, g: string): string =>
  `${g}\nfunction m(ps: array<${type}, 2>): array<${type}, 2> { return ps.map(g); }\n` +
  `export function f(): f32 { ${MAPPED.replaceAll('P', type)} }`;

const refused: readonly (readonly [string, string, string, string])[] = [
  [
    'the objects that map takes from a local arrow with no type that calls a parameter',
    `${P}\nfunction m(ps: array<P, 2>, k: (p: P) => P): array<P, 2> { ` +
      'const g = (p: P) => k(p); return ps.map(g); }\n' +
      'export function f(): f32 { const h = (p: P): P => p; ' +
      `${MAPPED.replace('m(ps)', 'm(ps, h)')} }`,
    'TS8099',
    calledObject('m(ps, h)'),
  ],
  [
    'the objects that map takes, of a type parameter with the name of an alias of a number',
    `${P}\ntype T = f32;\nfunction m<T>(ps: array<T, 2>): array<T, 2> { ` +
      `const g = (p: T): T => p; return ps.map(g); }\nexport function f(): f32 { ${MAPPED} }`,
    'TS8099',
    calledObject('m(ps)'),
  ],
  [
    'the objects that map takes from an arrow, of such a type parameter',
    `${P}\ntype T = f32;\nfunction m<T>(ps: array<T, 2>): array<T, 2> { ` +
      `return ps.map((p: T): T => p); }\nexport function f(): f32 { ${MAPPED} }`,
    'TS8099',
    calledObject('m(ps)'),
  ],
  [
    'the objects that map takes from a parameter that hides a function of the file',
    `${P}\nfunction g(p: P): f32 { return p.x; }\n` +
      'function m(ps: array<P, 2>, g: (p: P) => P): array<P, 2> { return ps.map(g); }\n' +
      'export function f(): f32 { const h = (p: P): P => p; ' +
      `${MAPPED.replace('m(ps)', 'm(ps, h)')} }`,
    'TS8099',
    calledObject('m(ps, h)'),
  ],
  [
    'a function of a switch clause that makes its value, which is no function of the file',
    `export function f(): f32 { switch (i32(1.)) { default: ${NEW} ${VECTOR} } }`,
    'TS8005',
    COMPONENT,
  ],
  [
    'an object of a local function that makes it, which is no function of the file (rule 3)',
    `${P}\nexport function f(): f32 { function mk(p: P): P { return new P(); } ${OBJECT} }`,
    'TS8099',
    calledObject('mk(v)'),
  ],
  [
    'a function that gives back a module variable',
    'let m: vec2 = vec2(1., 2.);\nfunction cap(): vec2 { return m; }\n' +
      'export function f(): f32 { const a = cap(); a.x = 5.; return a.x + m.x; }',
    'TS8005',
    COMPONENT,
  ],
  [
    'a function of the namespace around the call',
    inside(`namespace N { ${SAME} export function f(): f32 { ${VECTOR} } }`),
    'TS8005',
    COMPONENT,
  ],
  [
    'a function of an outer namespace',
    inside(
      `namespace N { ${SAME} export namespace M { export function f(): f32 { ${VECTOR} } } }`,
      'N.M.f()',
    ),
    'TS8005',
    COMPONENT,
  ],
  [
    'a function of a namespace with a dotted name',
    inside(`namespace N.M { ${SAME} export function f(): f32 { ${VECTOR} } }`, 'N.M.f()'),
    'TS8005',
    COMPONENT,
  ],
  [
    'a function of another block of the namespace',
    inside(
      `namespace N { export ${SAME} }\nnamespace N { export function f(): f32 { ${VECTOR} } }`,
    ),
    'TS8005',
    COMPONENT,
  ],
  [
    'a function of a namespace that hides one of the file',
    inside(`${NEW}\nnamespace N { ${SAME} export function f(): f32 { ${VECTOR} } }`),
    'TS8005',
    COMPONENT,
  ],
  [
    'a function of the file, which another block of the namespace hides only for itself',
    inside(
      `${SAME}\nnamespace N { ${NEW} }\nnamespace N { export function f(): f32 { ${VECTOR} } }`,
    ),
    'TS8005',
    COMPONENT,
  ],
  [
    'a function of a namespace under the name of a builtin',
    inside(
      'namespace N { function normalize(p: vec2): vec2 { return p; } export function f(): f32 { ' +
        'let v = vec2(1., 2.); const a = normalize(v); a.x = 5.; return a.x + v.x; } }',
    ),
    'TS8005',
    COMPONENT,
  ],
  [
    'a local function that hides one of the file',
    `${NEW}\nexport function f(): f32 { ${SAME} ${VECTOR} }`,
    'TS8005',
    COMPONENT,
  ],
  [
    'a function that a switch clause declares',
    `export function f(): f32 { switch (i32(1.)) { default: ${SAME} ${VECTOR} } }`,
    'TS8005',
    COMPONENT,
  ],
  [
    'the elements that map takes from a function of the namespace',
    inside(
      `${P}\nfunction g(p: P): f32 { return p.x; }\nnamespace N { function g(p: P): P { return p; } ` +
        `${MAPS} { return ps.map(g); } export function f(): f32 { ${MAPPED} } }`,
    ),
    'TS8099',
    calledObject('m(ps)'),
  ],
  [
    'the elements that map takes from a local function',
    `${P}\nfunction g(p: P): f32 { return p.x; }\n` +
      `${MAPS} { const g = (p: P): P => p; return ps.map(g); }\nexport function f(): f32 { ${MAPPED} }`,
    'TS8099',
    calledObject('m(ps)'),
  ],
  [
    'the elements that map takes, of a class of a namespace',
    `${M}\n${mapped('M.P', 'function g(p: M.P): M.P { return p; }')}`,
    'TS8099',
    calledObject('m(ps)'),
  ],
  [
    'the elements that map takes, of a class whose name begins as a texture does',
    `class textureP { x: f32 = 1.; }\n${mapped('textureP', 'function g(p: textureP): textureP { return p; }')}`,
    'TS8099',
    calledObject('m(ps)'),
  ],
  [
    'a number that a function of a switch clause gives in two readings',
    'export function f(): f32 { switch (i32(1.)) { default: ' +
      'function mk() { return 3000000000 | 0; } const a = mk(); return f32(a % 7); } }',
    'TS8003',
    '"a" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "%" does not say which value it means. Write "const a: u32 = mk()" for the u32 value.',
  ],
  [
    'a parameter that hides a function of the file',
    `${NEW}\nfunction g(mk: (p: vec2) => vec2): f32 { ${VECTOR} }\n` +
      'export function f(): f32 { return g((p) => p); }',
    'TS8005',
    COMPONENT,
  ],
  [
    'an object from a local arrow that hides a function of the file',
    `${P}\nfunction mk(p: P): P { return new P(); }\n` +
      `export function f(): f32 { const mk = (p: P): P => p; ${OBJECT} }`,
    'TS8099',
    calledObject('mk(v)'),
  ],
  [
    'an object from a local function that gives back what another local function picks',
    `${P}\nexport function f(): f32 { function mk(p: P): P { return p; } ` +
      'const k = (p: P): P => mk(p); const v = new P(); const a = k(v); a.x = 5.; return a.x + v.x; }',
    'TS8099',
    calledObject('k(v)'),
  ],
  [
    'an object from a parameter that hides a local function',
    `${P}\nexport function f(): f32 { function mk(p: P): P { return new P(); } ` +
      `const n = (mk: (p: P) => P): f32 => { ${OBJECT} }; return n((p) => p); }`,
    'TS8099',
    calledObject('mk(v)'),
  ],
  [
    'an object that a function of the namespace picks',
    inside(
      `${P}\nnamespace N { function pick(p: P, q: P): P { return p.x > 0. ? p : q; } ` +
        'export function f(): f32 { const v = new P(); const w = new P(); ' +
        'const a = pick(v, w); a.x = 5.; return a.x + v.x; } }',
    ),
    'TS8099',
    calledObject('pick(v, w)'),
  ],
];

const NUMBERS =
  'const ps: array<P, 2> = [new P(), new P()]; const a = m(ps); a[0] = 5.; return a[0] + ps[0].x;';

const taken: readonly (readonly [string, string])[] = [
  [
    'the vectors that map takes from a local function, which are values (OD-5)',
    'function m(ps: array<vec2, 2>): array<vec2, 2> { const g = (p: vec2): vec2 => p; ' +
      'return ps.map(g); }\nexport function f(): f32 { ' +
      'const ps: array<vec2, 2> = [vec2(1., 2.), vec2(3., 4.)]; const a = m(ps); ' +
      'a[0] = vec2(5., 6.); return a[0].x + ps[0].x; }',
  ],
  [
    'the numbers that map takes from a local function that hides one of the file',
    `${P}\nfunction g(p: P): P { return p; }\nfunction m(ps: array<P, 2>): array<f32, 2> { ` +
      `const g = (p: P): f32 => p.x + 1.; return ps.map(g); }\nexport function f(): f32 { ${NUMBERS} }`,
  ],
  [
    'the numbers that map takes from a parameter that hides a function of the file',
    `${P}\nfunction g(p: P): P { return p; }\n` +
      'function m(ps: array<P, 2>, g: (p: P) => f32): array<f32, 2> { return ps.map(g); }\n' +
      `export function f(): f32 { ${NUMBERS.replace('m(ps)', 'm(ps, (p) => p.x + 1.)')} }`,
  ],
  [
    'the numbers that map takes from a parameter with a named type that hides a function of the file',
    `${P}\ntype G = (p: P) => f32;\nfunction g(p: P): P { return p; }\n` +
      'function m(ps: array<P, 2>, g: G): array<f32, 2> { return ps.map(g); }\n' +
      `export function f(): f32 { ${NUMBERS.replace('m(ps)', 'm(ps, (p) => p.x + 1.)')} }`,
  ],
  [
    'a function of the namespace that makes its value',
    inside(`namespace N { ${NEW} export function f(): f32 { ${VECTOR} } }`),
  ],
  [
    'a function of the namespace that hides one of the file and makes its value',
    inside(`${SAME}\nnamespace N { ${NEW} export function f(): f32 { ${VECTOR} } }`),
  ],
  [
    'a function of the file that makes its value, beside a hidden one of another block',
    inside(
      `${NEW}\nnamespace N { ${SAME} }\nnamespace N { export function f(): f32 { ${VECTOR} } }`,
    ),
  ],
  [
    'the numbers that map takes from a function of the namespace',
    inside(
      `${P}\nnamespace N { function g(p: P): f32 { return p.x; } ` +
        'function m(ps: array<P, 2>): array<f32, 2> { return ps.map(g); } ' +
        'export function f(): f32 { const ps: array<P, 2> = [new P(), new P()]; ' +
        'const a = m(ps); a[0] = 5.; return a[0] + ps[0].x; } }',
    ),
  ],
  [
    'a function that writes an object of a class of a namespace',
    `${M}\nfunction w(p: M.P): void { p.x = 5.; }\n` +
      'export function f(): f32 { const v = new M.P(); w(v); return v.x; }',
  ],
  [
    'a function of the file, called in a namespace',
    inside(`${NEW}\nnamespace N { export function f(): f32 { ${VECTOR} } }`),
  ],
  [
    'an object that a function of the namespace gives back, as a second name of it',
    inside(
      `${P}\nnamespace N { function mk(p: P): P { return p; } export function f(): f32 { ${OBJECT} } }`,
    ),
  ],
  [
    'an object that a function of the namespace makes',
    inside(
      `${P}\nnamespace N { function mk(p: P): P { return new P(); } ` +
        `export function f(): f32 { ${OBJECT} } }`,
    ),
  ],
  [
    'an object that a function of the namespace writes',
    inside(
      `${P}\nnamespace N { function w(p: P): void { p.x = 5.; } ` +
        'export function f(): f32 { const v = new P(); w(v); return v.x; } }',
    ),
  ],
];

describe('the function that a call names, by the scope of the call (issue #2524)', () => {
  it.each(refused)('refuses a write through %s', (_, body, code, text) => {
    bothRefuse(program(body), code, text);
  });

  it.each(taken)('takes %s, with the value of TypeScript at each level', (_, body) => {
    const source = program(body);
    const { result } = bothTake(source);
    const want = typescriptValue(source);
    const got = LEVELS.map((level) =>
      compileModule(optimizeAt(result.module, level), { precision: 'f32' }).fns['f']!(),
    );
    expect(got).toEqual([want, want, want]);
  });
});
