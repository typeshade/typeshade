import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const HOST = 'a plain TypeScript file. A shader module imports only constants from one.';

const i32 = (expression: string): string =>
  `export function f(): i32 {\n  return ${expression};\n}\n`;

const refuse = (
  main: string,
  files: Record<string, string>,
  ...sentences: readonly string[]
): void => {
  bothRefuse(`"use typeshade";\n${main}`, 'TS8072', sentences, {
    compile: { readDocument: (name) => files[name] },
  });
};

const named = (plain: string, ...sentences: readonly string[]): void =>
  refuse(`import { A } from "./p";\n${i32('A')}`, { 'p.ts': plain }, ...sentences);

const noValue = (plain: string, detail: string): void =>
  named(plain, `"A" of "./p.ts" has no value at compile time: ${detail}.`);

const holds = (plain: string, what: string): void =>
  named(plain, `"A" of "./p.ts" is ${what}, which a shader has no value for.`);

describe('an import of what is not a constant (Rule 3.9)', () => {
  it('refuses a function, a class and a function held by a const', () => {
    for (const plain of ['export function A() {}', 'export const A = () => 1;']) {
      named(plain, `"A" is a function of "./p.ts", ${HOST}`);
    }
    for (const plain of ['export class A {}', 'export const A = class {};']) {
      named(plain, `"A" is a class of "./p.ts", ${HOST}`);
    }
  });

  it('refuses a let and a var', () => {
    for (const plain of ['export let A = 1;', 'export var A = 1;']) {
      named(
        plain,
        '"A" is a variable of "./p.ts", and host code can change it. Declare it with const, or pass it as a uniform.',
      );
    }
  });

  it('refuses a type, by import type and by name', () => {
    const files = { 'p.ts': 'export interface T { a: number }\nexport const K = 1;' };
    const sentence = `"T" is a type of "./p.ts", ${HOST}`;
    refuse(`import type { T } from "./p";\n${i32('1')}`, files, sentence);
    refuse(`import { T, K } from "./p";\n${i32('K')}`, files, sentence);
  });

  it('refuses an enum where a type is written', () => {
    refuse(
      'import { M } from "./p";\nexport function f(m: M): i32 {\n  return 1;\n}\n',
      { 'p.ts': 'export enum M { A }' },
      '"M" of "./p.ts" gives a value and is not a type.',
    );
  });

  it('refuses a name the file does not export', () => {
    refuse(
      `import { B } from "./p";\n${i32('B')}`,
      { 'p.ts': 'export const A = 1;\nconst B = 2;' },
      '"./p" has no export "B".',
    );
  });
});

describe('a value with no meaning on the GPU', () => {
  it('refuses a string, null, undefined and a bigint', () => {
    holds('export const A = "x";', 'a string');
    holds('export const A = null;', 'null');
    holds('export const A = undefined;', 'undefined');
    holds('export const A = [1][3];', 'undefined');
    holds('export const A = 1n << 2n;', 'a bigint');
  });

  it('refuses a NaN and an infinity', () => {
    for (const [plain, value] of [
      ['export const A = 0 / 0;', 'NaN'],
      ['export const A = 1 / 0;', 'Infinity'],
      ['export const A = Math.log(0);', '-Infinity'],
    ] as const) {
      named(plain, `"A" of "./p.ts" is ${value}, which is not a constant a shader can hold.`);
    }
  });

  it('refuses a field of an object by its read, and a list by its element', () => {
    const files = { 'p.ts': 'export const O = { name: "id", run() {}, list: [1, "2"] };' };
    const read = (field: string, ...sentences: string[]): void =>
      refuse(`import { O } from "./p";\n${i32(field)}`, files, ...sentences);
    read('O.name', '"O.name" of "./p.ts" is a string, which a shader has no value for.');
    read('O.run', '"O.run" of "./p.ts" is a function, which a shader has no value for.');
    read('O.list[0]', '"O.list[1]" of "./p.ts" is a string, which a shader has no value for.');
    read('O.gone', '"O.gone" of "./p.ts" is undefined, which a shader has no value for.');
  });
});

describe('a value that needs a run', () => {
  it('refuses a call, Math.random and new', () => {
    noValue('export const A = readSize();', 'it calls "readSize()"');
    noValue('export const A = Math.random();', 'it calls "Math.random()"');
    noValue('export const A = [1].map((x) => x);', 'it calls "[1].map()"');
    noValue('export const A = new Date();', 'it calls "new Date()"');
  });

  it('refuses a getter and an unknown name', () => {
    noValue('export const A = { get v() { return 1; } }.v;', 'it runs the getter or setter "v"');
    noValue('export const A = window.size;', 'it reads "window", which this file does not declare');
  });

  it('reads a Math and a round of the file as its own', () => {
    noValue(
      'const Math = { round: (x: number) => x };\nexport const A = Math.round(2.5);',
      'it calls "Math.round()"',
    );
    noValue('import { round } from "./r";\nexport const A = round(2.5);', 'it calls "round()"');
  });

  it('refuses a variable or an unresolved import that a constant reads', () => {
    noValue(
      'let n = 1;\nexport const A = n + 1;',
      'it reads "n", a variable that host code can change',
    );
    noValue(
      'import { n } from "./gone";\nexport const A = n;',
      'it reads "n" of "./gone", which was not found',
    );
  });

  it('refuses a declaration with no value', () => {
    noValue('export declare const A: number;', '"A" is declared without a value');
  });

  it('refuses a file with a syntax error', () => {
    noValue('export const A = 1;\nexport const B = ;', '"p.ts" has a syntax error');
  });
});

describe('a constant read too early', () => {
  it('refuses a read before the declaration, and through a cycle of one file', () => {
    noValue('export const A = B * 2;\nconst B = 1;', 'it reads "B" before its declaration');
    noValue('export const A = A + 1;', 'it reads "A" before its declaration');
    noValue('export const A = E.X;\nenum E { X }', 'it reads "E" before its declaration');
  });

  it('refuses a read that the host runs before the declaration, across files', () => {
    refuse(
      `import { A } from "./a";\n${i32('A')}`,
      {
        'a.ts': 'import { B } from "./b";\nexport const C = 1;\nexport const A = B;',
        'b.ts': 'import { C } from "./a";\nexport const B = C;',
      },
      '"A" of "./a.ts" has no value at compile time: it reads "C" before its declaration.',
    );
    refuse(
      `import { A } from "./a";\n${i32('A')}`,
      {
        'a.ts': 'import { B } from "./b";\nexport const A = B + 1;',
        'b.ts': 'import { A } from "./a";\nexport const B = A + 1;',
      },
      '"A" of "./a.ts" has no value at compile time: it reads "A" before its declaration.',
    );
  });
});

describe('a list or an object that its file writes', () => {
  const written = (plain: string, line: number, target: string): void =>
    refuse(
      `import { A } from "./p";\n${i32('A.s')}`,
      { 'p.ts': plain },
      `"A" of "./p.ts" is not constant: line ${String(line)} writes "${target}".`,
    );

  it('refuses every form of write by its own name', () => {
    const head = 'export const A = { s: 1, list: [1] };\n';
    written(`${head}A.s = 2;`, 2, 'A.s');
    written(`${head}A.s += 2;`, 2, 'A.s');
    written(`${head}A.s++;`, 2, 'A.s');
    written(`${head}--A.s;`, 2, 'A.s');
    written(`${head}delete A.s;`, 2, 'A.s');
    written(`${head}export function g() { A["s"] = 3; }`, 2, 'A["s"]');
    written(`${head}(A as any).s = 2;`, 2, '(A as any).s');
    written(`${head}[A.s] = [4];`, 2, 'A.s');
    written(`${head}for (A.s of [1]) {}`, 2, 'A.s');
    written(`${head}A.list.push(2);`, 2, 'A.list');
    written(`${head}A.list.sort();`, 2, 'A.list');
  });

  it('refuses a constant that reads a written one', () => {
    named(
      'const B = { s: 1 };\nB.s = 2;\nexport const A = B.s;',
      '"A" of "./p.ts" is not constant: line 2 writes "B.s".',
    );
  });

  it('does not read a local of the same name as a write', () => {
    bothTake(`"use typeshade";\nimport { A } from "./p";\n${i32('A.s')}`, {
      compile: {
        readDocument: () =>
          'export const A = { s: 1 };\nfunction g(A: { s: number }) { A.s = 2; }\n' +
          'function h() { const A = [1]; A.push(1); }',
      },
    });
  });
});

describe('what a shader cannot do with an imported value', () => {
  const files = {
    'p.ts': 'export const O = { s: 1, n: { t: 2 }, objects: [{ a: 1 }] };\nexport const N = 1;',
  };

  it('refuses a write', () => {
    refuse(
      'import { O } from "./p";\nexport function f(): void {\n  O.s = 2;\n}\n',
      files,
      '"O.s" of "./p.ts" is a constant of a plain TypeScript file, and a shader cannot write it.',
    );
    refuse(
      'import { N } from "./p";\nexport function f(): void {\n  N++;\n}\n',
      files,
      '"N" of "./p.ts" is a constant of a plain TypeScript file, and a shader cannot write it.',
    );
  });

  it('says the forms that are not supported yet', () => {
    const use = (body: string, sentence: string): void =>
      refuse(
        `import { O } from "./p";\nexport function f(k: i32): void {\n  ${body}\n}\n`,
        files,
        sentence,
      );
    use(
      'const l = O;',
      '"O" of "./p.ts" is an object, and reading it as a whole is not supported yet. Read one field of it.',
    );
    use(
      'const l = O.n;',
      '"O.n" of "./p.ts" is an object, and reading it as a whole is not supported yet. Read one field of it.',
    );
    use(
      'const l = O[k];',
      `Reading a field of "O" of "./p.ts" by a computed key is not supported yet. Write the field's name.`,
    );
    use(
      'const l = O.objects[0];',
      '"O.objects" of "./p.ts" is a list that holds objects, which is not supported yet.',
    );
  });

  it('says that a re-export from a shader module is not supported yet', () => {
    const sentence =
      '"./p" is a plain TypeScript file, and re-exporting from one in a shader module is not ' +
      'supported yet. Import the names you use, and export constants of them.';
    refuse(`export { N } from "./p";\n${i32('1')}`, files, sentence);
    refuse(`export * from "./p";\n${i32('1')}`, files, sentence);
    refuse(
      `import { N } from "./p";\nexport { N };\n${i32('1')}`,
      files,
      'Re-exporting "N" of "./p.ts", a plain TypeScript file, from a shader module is not ' +
        'supported yet. Import it, and export a constant of it: export const value = N;',
    );
  });
});
