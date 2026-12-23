import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const i32 = (expression: string): string =>
  `export function f(): i32 {\n  return ${expression};\n}\n`;

const reading = (name: string, files: Record<string, string>): [string, object] => [
  `"use typeshade";\nimport { ${name} } from "./a";\n${i32(name)}`,
  { compile: { readDocument: (file: string) => files[file] } },
];

const noValue = (files: Record<string, string>, detail: string, name = 'A'): void => {
  const [source, options] = reading(name, files);
  bothRefuse(
    source,
    'TS8072',
    `"${name}" of "./a.ts" has no value at compile time: ${detail}.`,
    options,
  );
};

const one = (plain: string, detail: string): void => noValue({ 'a.ts': plain }, detail);

const written = (plain: string, line: number, target: string, name = 'A'): void => {
  const [source, options] = reading(name, { 'a.ts': plain });
  bothRefuse(
    source,
    'TS8072',
    `"${name}" of "./a.ts" is not constant: line ${line} writes "${target}".`,
    options,
  );
};

const takes = (files: Record<string, string>, name = 'A'): void => {
  bothTake(...reading(name, files));
};

describe('a read before the declaration, however it is reached (Rule 3.9)', () => {
  it('refuses it through a module namespace', () => {
    noValue(
      {
        'a.ts': 'export { Y } from "./b";\nexport const X = 1;',
        'b.ts': 'import * as A from "./a";\nexport const Y = A.X + 1;',
      },
      'it reads "X" before its declaration',
      'Y',
    );
  });

  it('refuses a file that reads its own later constant through an import', () => {
    one(
      'import * as me from "./a";\nexport const A = me.B;\nexport const B = 1;',
      'it reads "B" before its declaration',
    );
    one(
      'import { B as C } from "./a";\nexport const A = C;\nexport const B = 1;',
      'it reads "B" before its declaration',
    );
  });

  it('refuses an enum member that reads a later one', () => {
    one(
      'const P = 10;\nenum E { B = P, P = 1 }\nexport const A = E.B;',
      'it reads "P" before its declaration',
    );
    one('enum E { B = E.P, P = 1 }\nexport const A = E.B;', 'it reads "P" before its declaration');
  });

  it('takes no order from an import used only as a type', () => {
    takes(
      {
        'a.ts': 'export { X as A } from "./x";\nexport { Y } from "./y";',
        'x.ts': 'import { T } from "./y";\nexport const X = 1;\nexport const q: T = 1;',
        'y.ts': 'import { X } from "./x";\nexport type T = number;\nexport const Y = X + 1;',
      },
      'Y',
    );
  });
});

describe('every binding of a plain file hides the global (Rule 3.9)', () => {
  const variable = 'it reads "Math", a variable that host code can change';

  it('binds a var hoisted from a nested statement', () => {
    const fake = 'var Math: any = { PI: 3 };';
    for (const statement of [
      `if (1) { ${fake} }`,
      `for (var n = 0, Math: any = 1; n < 1; n++) {}`,
      `for (var Math of [1]) {}`,
      `for (var Math in {}) {}`,
      `while (false) { ${fake} }`,
      `do { ${fake} } while (false);`,
      `try { ${fake} } catch {} finally {}`,
      `try {} catch { ${fake} }`,
      `switch (1) { case 1: ${fake} }`,
      `label: { ${fake} }`,
      `if (1) {} else { var { Math } = {} as any; }`,
    ]) {
      one(`${statement}\nexport const A = Math.PI;`, variable);
    }
  });

  it('refuses an import alias', () => {
    one(
      'namespace N { export const Math = { PI: 3 }; }\nimport Math = N.Math;\nexport const A = Math.PI;',
      '"Math" is an import-equals alias, which is not supported yet',
    );
  });

  it('refuses a declared enum, which the host does not have', () => {
    one('declare enum E { P = 1 }\nexport const A = E.P;', '"E" is declared without a value');
  });
});

describe('what the evaluator does not model is refused (Rule 3.9)', () => {
  it('refuses a member of Math outside the allowed set', () => {
    for (const member of ['random', 'f16round', 'toString']) {
      one(`export const A = Math.${member} ? 1 : 2;`, `it needs a run of "Math.${member}"`);
    }
    one('export const A = { ...Math };', 'it spreads "Math"');
  });

  it('refuses an enum merged with a namespace', () => {
    one(
      'enum E { P = 1 }\nnamespace E { export const B = 2; }\nexport const A = E.B ?? 5;',
      '"E" is merged with a namespace, which is not supported yet',
    );
  });

  it('refuses the rest of an object beside a computed key', () => {
    one(
      'const k = "a";\nconst o = { a: 1, b: 2 };\nconst { [k]: x, ...rest } = o;\nexport const A = (rest as any).a ?? 5;',
      'it takes the rest of an object beside a computed key',
    );
  });

  it('refuses the holes and the keys it does not model', () => {
    one(
      'export const A = ({ 0: 5, ...[, 1] } as any)[0] ?? 9;',
      'it spreads a list with a hole or an undefined element into an object',
    );
    one(
      'export const A = ({ 1n: 5 } as any)[1] ?? 9;',
      'it has a key that is not a string or a number',
    );
    one(
      'const o = { a: 1 };\nexport const A = (o as any).__proto__ ? 1 : 2;',
      'it reads "__proto__"',
    );
    one(
      'const [x] = { 0: 1 } as any;\nexport const A = x;',
      'it destructures a value that is not a list',
    );
  });

  it('refuses Math where the file writes it or hands it on', () => {
    const changed = (statement: string, target: string): void =>
      one(
        `${statement}\nexport const A = Math.round(2.5);`,
        `it reads "Math", and line 1 may change "${target}"`,
      );
    changed('(Math as any).round = (x: number) => x;', '(Math as any).round');
    changed('(Math as any)["round"] = 1;', '(Math as any)["round"]');
    changed('delete (Math as any).round;', '(Math as any).round');
    changed('(globalThis.Math as any).round = 1;', '(globalThis.Math as any).round');
    changed('Object.assign(Math, { round: 1 });', 'Math');
    changed('const m: any = Math;', 'Math');
    noValue(
      {
        'a.ts': 'import "./patch";\nexport const A = Math.round(2.5);',
        'patch.ts': '(Math as any).round = 1;\nexport {};',
      },
      'it reads "Math", and line 1 of "patch.ts" may change "(Math as any).round"',
    );
  });

  it('takes the reads of Math that change nothing', () => {
    takes({
      'a.ts':
        'const { PI, round } = Math;\nexport const A = round(PI) + Math.max(1, 2) + (typeof Math === "object" ? 1 : 0);',
    });
  });
});

describe('a write by the file, however it is spelled (Rule 3.9)', () => {
  const list = 'export const A = [1, 2];\n';

  it('sees a mutating call', () => {
    for (const call of ['A["push"](3)', '(A.push)(3)', 'A.push!(3)', 'A?.push(3)']) {
      written(`${list}${call};`, 2, 'A');
    }
    written(`${list}A.push.call(A, 3);`, 2, 'A');
    written('export const A = { b: [1] };\n(A.b["push"])(3);', 2, 'A.b');
  });

  it('sees a write through an expression that picks the object', () => {
    const two = 'export const A = { s: 1 };\nconst B = { s: 2 };\n';
    written(`${two}(true ? A : B).s = 5;`, 3, '(true ? A : B).s');
    written(`${two}(B || A).s = 5;`, 3, '(B || A).s');
    written(`${two}(B, A).s++;`, 3, '(B, A).s');
    written(
      'export const A = { n: { s: 1 } };\nconst B = { n: { s: 2 } };\n(true ? B : A).n.s = 5;',
      3,
      '(true ? B : A).n.s',
    );
  });
});

describe('a name that two export-all declarations give differently (Rule 3.9)', () => {
  const files = {
    'p.ts': "export * from './a'; export * from './b';\nexport const L = 1;",
    'a.ts': 'export const K = 1;',
    'b.ts': 'export const K = 2;',
  };

  it('is not exported, as in TypeScript', () => {
    bothRefuse(
      `"use typeshade";\nimport { K } from "./p";\n${i32('K')}`,
      'TS8072',
      '"./p" has no export "K".',
      { compile: { readDocument: (file: string) => files[file as keyof typeof files] } },
    );
  });
});
