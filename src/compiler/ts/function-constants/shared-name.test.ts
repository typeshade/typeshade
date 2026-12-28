// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../testing/typescript-value.js';

const G =
  'type F = (a: f32) => f32;\n' +
  [1, 2, 3, 4]
    .map((n) => `function g${String(n)}(a: f32): f32 { return a + ${String(n)}.; }\n`)
    .join('');

type Case = readonly [name: string, before: string, body: string, want: number];

const takes = (cases: readonly Case[]): void => {
  for (const [name, before, body, want] of cases) {
    it(name, () => {
      takesAsTypeScript(fragmentProgram(`return ${body};`, G + before), 'f', [], want);
    });
  }
};

const sharedBy = (written: string, emitted: string): string =>
  `"${emitted}" is the emitted name of "${written}" and of another declaration; rename one of them.`;

describe('two declarations that keep one emitted name', () => {
  const refuses = (name: string, before: string, body: string, sentence: string): void => {
    it(name, () => {
      bothRefuse(fragmentProgram(`return ${body};`, G + before), 'TS8023', sentence);
    });
  };
  refuses(
    'a constant of the file and one of a namespace',
    'const N_q = g1;\nnamespace N { export const q = g2; }\n',
    'N_q(1.) + N.q(1.)',
    sharedBy('N.q', 'N_q'),
  );
  refuses(
    'a function of the file and a constant of a namespace',
    'function N_q(a: f32): f32 { return a; }\nnamespace N { export const q = g2; }\n',
    'N_q(1.) + N.q(1.)',
    sharedBy('N.q', 'N_q'),
  );
  refuses(
    'a number of the file and a constant of a namespace',
    'const N_q = 2.;\nnamespace N { export const q = g2; }\n',
    'N_q + N.q(1.)',
    sharedBy('N.q', 'N_q'),
  );
  refuses(
    'statics of two classes',
    'class A { static b_c: F = g1; }\nclass A_b { static c: F = g2; }\n',
    'A.b_c(1.) + A_b.c(1.)',
    sharedBy('A_b.c', 'A_b_c'),
  );
  refuses(
    'a static that a method reads through this',
    'class A { static b_c: F = g1; }\n' +
      'class A_b { static c: F = g2; static r(): f32 { return this.c(1.); } }\n',
    'A.b_c(1.) + A_b.r()',
    sharedBy('A_b.c', 'A_b_c'),
  );
  takes([
    [
      'one whose name only another class has',
      'class A { static b_c: F = g1; }\nclass A_b { static c: F = g2; }\n' +
        'class X { static c: F = g2; }\n',
      'A.b_c(1.) * 10. + X.c(1.)',
      23,
    ],
    [
      'one whose name a field of an interface has',
      'namespace N { export const q = g2; }\nconst N_q = g1;\n' +
        'interface S { N_q: f32 }\nfunction h(s: S): f32 { return s.N_q; }\n',
      'N.q(1.) * 10. + h({ N_q: 4. })',
      34,
    ],
    [
      'one that nothing reads',
      'const N_q = g1;\nnamespace N { export const q = g2; }\n',
      'N_q(1.)',
      2,
    ],
    [
      'two of one function',
      'const N_q = g1;\nnamespace N { export const q = g1; }\n',
      'N_q(1.) * 10. + N.q(1.)',
      22,
    ],
  ]);
});
