// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { fragmentProgram, takesAsTypeScript } from '../../../../testing/typescript-value.js';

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

describe('the fresh name of a member', () => {
  const k = 'namespace q { export const k = g1; } export function r(): f32 { return q.k(1.); }';
  takes([
    [
      'is no prefix of a written member',
      `namespace N { class q { x = 1.; } ${k} }\n` +
        'namespace N { export class q { x = 2.; } export const a_q_k = g3; }\n',
      'N.r() * 10. + N.a_q_k(1.)',
      24,
    ],
    [
      'is no prefix of another fresh name',
      `namespace N { class q { x = 1.; } ${k} const q_k = g3; ` +
        'export function s(): f32 { return q_k(1.); } }\n' +
        'namespace N { export class q { x = 2.; } export const q_k = g4; }\n',
      '(N.r() * 10. + N.s()) * 10. + N.q_k(1.)',
      245,
    ],
    [
      'is not the fresh name of another namespace',
      'namespace N { const a_q = g1; export function r(): f32 { return a_q(1.); } }\n' +
        'namespace N { export const a_q = g2; }\n' +
        'namespace N_a { const q = g3; export function r(): f32 { return q(1.); } }\n' +
        'namespace N_a { export const q = g4; }\n',
      '((N.r() * 10. + N.a_q(1.)) * 10. + N_a.r()) * 10. + N_a.q(1.)',
      2345,
    ],
    [
      'is no prefix of the member of a private namespace that keeps its name',
      `namespace N { class q { x = 1.; } ${k} const q_k = g3; ` +
        'export function s(): f32 { return q_k(1.); } }\nnamespace N { export class q { x = 2.; } }\n',
      'N.r() * 10. + N.s()',
      24,
    ],
    [
      'nor of an exported one, after the longer name is made',
      'class N { x = 1.; q(): f32 { return 1.; } }\n' +
        'namespace N { const q_k = g3; export function s(): f32 { return q_k(1.); } }\n' +
        'namespace N { export class q { x = 2.; } export namespace q { export const k = g1; } }\n',
      'N.q.k(1.) * 10. + N.s()',
      24,
    ],
    [
      'nor where the longer name is made first',
      `namespace N { const q_k = g3; class q { x = 1.; } ${k} ` +
        'export function s(): f32 { return q_k(1.); } }\nnamespace N { export class q { x = 2.; } }\n',
      'N.r() * 10. + N.s()',
      24,
    ],
    [
      'is no function of the file',
      'namespace N { function q(): f32 { return 1.; } export function r(): f32 { return q(); } }\n' +
        'namespace N { export const q = 2.; }\nfunction N_a_q(): f32 { return 5.; }\n',
      '(N.r() * 10. + N.q) * 10. + N_a_q()',
      125,
    ],
  ]);
});
