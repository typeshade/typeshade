// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { fragmentProgram, takesAsTypeScript } from '../../../testing/typescript-value.js';

const G =
  'function g1(a: f32): f32 { return a + 1.; }\nfunction g2(a: f32): f32 { return a + 2.; }\n';

const split = (shown: string): string =>
  `"${shown}" is declared in two blocks of "namespace ${shown.slice(0, shown.lastIndexOf('.'))}", ` +
  'and not both are exported, so they are two names. A shader with both is not supported yet. ' +
  'Rename one of them.';

describe('a name that two blocks of a namespace keep apart', () => {
  const refused: readonly (readonly [string, string, string])[] = [
    [
      'function constants, one private',
      'namespace N { const q = g1; }\nnamespace N { export const q = g2; }\n',
      'return N.q(1.);',
    ],
    [
      'numbers, one private',
      'namespace N { const q = 5.; }\nnamespace N { export const q = 7.; }\n',
      'return N.q;',
    ],
    [
      'a private function and an exported constant',
      'namespace N { function q(a: f32): f32 { return a; } }\n' +
        'namespace N { export const q = g2; }\n',
      'return N.q(1.);',
    ],
    [
      'two private constants',
      'namespace N { const q = g1; export function r(): f32 { return q(1.); } }\n' +
        'namespace N { const q = g2; export function s(): f32 { return q(1.); } }\n',
      'return N.r() + N.s();',
    ],
    [
      'an exported function and a private one',
      'namespace N { export function q(a: f32): f32 { return a; } }\n' +
        'namespace N { function q(a: f32): f32 { return a + 1.; } }\n',
      'return N.q(1.);',
    ],
  ];

  for (const [name, namespaces, body] of refused) {
    it(`refuses ${name}`, () => {
      bothRefuse(fragmentProgram(body, G + namespaces), 'TS8014', split('N.q'));
    });
  }

  it('refuses it in a nested namespace', () => {
    bothRefuse(
      fragmentProgram(
        'return N.M.q;',
        'namespace N { export namespace M { const q = 1.; } }\n' +
          'namespace N { export namespace M { export const q = 2.; } }\n',
      ),
      'TS8014',
      split('N.M.q'),
    );
  });

  it('takes two blocks whose names differ, with a private one in each', () => {
    takesAsTypeScript(
      fragmentProgram(
        'return N.r() + N.s();',
        'namespace N { const a = 1.; export function r(): f32 { return a; } }\n' +
          'namespace N { const b = 2.; export function s(): f32 { return b; } }\n',
      ),
      'f',
      [],
      3,
    );
  });
});
