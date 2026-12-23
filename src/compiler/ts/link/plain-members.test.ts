import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const from = (files: Record<string, string>): object => ({
  compile: { readDocument: (file: string) => files[file] },
});

const i32 = (body: string): string => `export function f(): i32 {\n  ${body}\n}\n`;

const reads = (head: string, body = 'return K;'): string =>
  `"use typeshade";\nimport ${head};\n${i32(body)}`;

const missing = (files: Record<string, string>, name = 'DEBUG'): void => {
  bothRefuse(
    reads('{ K } from "./a"'),
    'TS8072',
    `"K" of "./a.ts" has no value at compile time: it reads "${name}", which no file exports under that name.`,
    from(files),
  );
};

const member = 'import * as env from "./env.js";\nexport const K = env.DEBUG ? 1 : 4;';

describe('a member that a module namespace does not visibly export (Rule 3.9)', () => {
  it('needs a run in a CommonJS file', () => {
    missing({ 'a.ts': member, 'env.js': 'exports.DEBUG = true;' });
    missing({ 'a.ts': member, 'env.js': 'module.exports = { DEBUG: true };' });
  });

  it('needs a run behind "export =" and in a declaration file', () => {
    missing({
      'a.ts': member,
      'env.ts': 'const all = { DEBUG: true };\nexport = all;',
    });
    missing({
      'a.ts': member,
      'env.d.ts': 'export const OTHER: number;',
      'env.js': 'exports.DEBUG = true;',
    });
  });

  it('needs a run where two export-all declarations give the name', () => {
    missing({
      'a.ts': member,
      'env.ts': "export * from './t';\nexport * from './v';",
      't.ts': 'export interface DEBUG { a: number }',
      'v.ts': 'export const DEBUG = 1;',
    });
  });

  it('needs a run where an export-all reaches a CommonJS file', () => {
    bothRefuse(
      reads('{ K } from "./a"'),
      'TS8072',
      '"K" of "./a.ts" has no value at compile time: "./c.js", which its file re-exports with ' +
        '"export *", reads as a CommonJS file, and the names it exports are not known.',
      from({
        'a.ts': member,
        'env.ts': "export * from './v';\nexport * from './c.js';",
        'v.ts': 'export const DEBUG = 1;',
        'c.js': 'exports.DEBUG = 2;',
      }),
    );
  });
});

describe('a member that no source states (Rule 3.9)', () => {
  const absent = (plain: string, detail: string): void => {
    bothRefuse(
      reads('{ K } from "./a"'),
      'TS8072',
      `"K" of "./a.ts" has no value at compile time: ${detail}.`,
      from({ 'a.ts': plain }),
    );
  };

  it('is not guessed on a number, a list or an enum', () => {
    absent('export const K = (5 as any).x ?? 1;', 'it reads "x", which is not stated');
    absent('export const K = ([1] as any).x ?? 1;', 'it reads "x", which is not stated');
    absent(
      'enum E { A }\nexport const K = (E as any).Z ?? 1;',
      'it reads "Z", which is not stated',
    );
  });

  it('is undefined past the end of a list and for an absent field of a literal', () => {
    bothTake(
      reads('{ K } from "./a"'),
      from({
        'a.ts':
          'const o: { a?: number } = {};\nconst l: number[] = [];\nexport const K = o.a ?? l[3] ?? 1;',
      }),
    );
  });
});

describe('a name that only a type exports (Rule 3.9)', () => {
  it('does not export the constant of the same name', () => {
    bothRefuse(
      reads('{ X } from "./a"', 'return X;'),
      'TS8072',
      '"X" is a type of "./a.ts", a plain TypeScript file. A shader module imports only constants from one.',
      from({ 'a.ts': 'export type X = number;\nconst X = 5;' }),
    );
  });
});

describe('a JavaScript file with a syntax error (Rule 3.9)', () => {
  it('gives no constant', () => {
    bothRefuse(
      reads('{ K } from "./a.js"'),
      'TS8072',
      '"K" of "./a.js" has no value at compile time: "a.js" has a syntax error.',
      from({ 'a.js': 'export const K = 1;\nexport const = ;' }),
    );
  });
});

describe('an optional field of an annotated plain value (Rule 12.7)', () => {
  const files = from({
    'p.ts': 'export const CFG: { size?: number; name?: string } = { size: 4 };',
  });
  const shader = (body: string): string =>
    `"use typeshade";\nimport { CFG } from "./p";\nfunction g(a: i32): i32 {\n  return a;\n}\n` +
    `export function f(i: i32): i32 {\n  ${body}\n}\n`;

  it('raises no error for the undefined of its type', () => {
    for (const body of [
      'return g(CFG.size);',
      'const k: i32 = CFG.size;\n  return k;',
      'return min(i, CFG.size);',
      'return g(CFG.size!);',
      'let k = CFG.size;\n  return g(k);',
    ]) {
      bothTake(shader(body), files);
    }
  });

  it('raises none where the read is inside a larger expression', () => {
    const more = from({
      'p.ts':
        'export const CFG: { size?: number; tint?: readonly number[] } = { size: 4, tint: [1, 2, 3] };',
    });
    const taken = (declared: string, body: string): void => {
      const program = `"use typeshade";\nimport { CFG } from "./p";\n${declared}\n`;
      bothTake(`${program}export function f(a: array<f32, 8>): f32 {\n  ${body}\n}\n`, more);
    };
    taken('', 'return CFG.size;');
    taken('', 'const k = CFG.size;\n  return k;');
    taken('', 'return a[CFG.size];');
    taken('', 'const xs: array<f32, 2> = [CFG.size, 1];\n  return xs[0];');
    taken('class S { a: f32 = CFG.size; }', 'return new S().a;');
    taken('class S { a: f32 = 0; }', 'const s: S = { a: CFG.size };\n  return s.a;');
    taken('function g(b: f32 = CFG.size): f32 { return b; }', 'return g();');
    taken('function g(b: array<f32, 3>): f32 { return b[0]; }', 'return g(CFG.tint);');
  });

  it('keeps a mismatch that undefined does not cause', () => {
    bothRefuse(
      shader('return g(CFG.name);'),
      'TS8072',
      '"CFG.name" of "./p.ts" is undefined, which a shader has no value for.',
      files,
    );
  });
});

describe('a barrel over a CommonJS file (Rule 3.9)', () => {
  const layout = 'export const K = 3;';

  it('refuses a name that the CommonJS file can hide, and says so', () => {
    for (const legacy of ['exports.K = 9;', 'const e = { K: 9 };\nexport = e;']) {
      bothRefuse(
        reads('{ K } from "./p"'),
        'TS8072',
        '"K" of "./p.ts" has no value at compile time: "./legacy", which its file re-exports with ' +
          '"export *", reads as a CommonJS file, and the names it exports are not known.',
        from({
          'p.ts': 'export * from "./layout";\nexport * from "./legacy";',
          'layout.ts': layout,
          'legacy.ts': legacy,
        }),
      );
    }
  });

  it('gives a name that the barrel states', () => {
    bothTake(
      reads('{ K } from "./p"'),
      from({
        'p.ts': 'export { K } from "./layout";\nexport * from "./legacy";',
        'layout.ts': layout,
        'legacy.ts': 'exports.other = 1;',
      }),
    );
  });
});

describe('JSX in a .js file (Rule 3.9)', () => {
  it('is no syntax error', () => {
    bothTake(
      reads('{ K } from "./a.js"'),
      from({
        'a.js': 'export const V = () => <div a={1}>hi</div>;\nexport const K = 3;',
      }),
    );
  });
});
