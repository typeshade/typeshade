// Verifies: Rule 12.5, Rule 12.6
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return exports['f']!();
}

const program = (before: string, body: string): string =>
  '"use typeshade"\n' +
  before +
  `export function f(): f32 {\n${body}\n}\n` +
  '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
  '  return vec4(f(), 0., 0., 1.);\n}\n';

const refusal = (shown: string): string =>
  `Function "mk" returns an object literal with a method, a getter or a setter as "${shown}", ` +
  `which is not supported: such a literal is a type of its own and does not convert to ` +
  `"${shown}".`;

describe('a returned object literal with members and a declared result (issue #2440)', () => {
  const refused: readonly (readonly [string, string, string])[] = [
    [
      'a getter that reads a parameter',
      'interface I { readonly m: f32 }\n' +
        'function mk(p: f32): I { return { get m(): f32 { return p * 2.; } }; }\n',
      'return mk(3.).m;',
    ],
    [
      'a getter that reads nothing',
      'interface I { readonly m: f32 }\nfunction mk(): I { return { get m(): f32 { return 6.; } }; }\n',
      'return mk().m;',
    ],
    [
      'a field beside a getter',
      'interface I { readonly m: f32; z: f32 }\n' +
        'function mk(): I { return { z: 1., get m(): f32 { return this.z * 2.; } }; }\n',
      'return mk().m;',
    ],
    [
      'a getter and a setter over a captured let',
      'interface I { m: f32 }\nfunction mk(): I {\n  let q = 1.;\n' +
        '  return { get m(): f32 { return q; }, set m(v: f32) { q = v; } };\n}\n',
      'const o = mk();\no.m = 5.;\nreturn o.m * 2.;',
    ],
  ];
  for (const [form, before, body] of refused) {
    it(`refuses ${form}`, () => {
      bothRefuse(program(before, body), 'TS8003', refusal('I'), {
        allowedWarnings: [NO_LIBRARY_WARNING],
      });
    });
  }

  const taken: readonly (readonly [string, string, string, number])[] = [
    [
      'a method of a contract',
      'interface J { m(): f32 }\n' +
        'function mk(p: f32): J { return { m(): f32 { return p * 2.; } }; }\n',
      'return mk(3.).m();',
      6,
    ],
  ];
  for (const [form, before, body, value] of taken) {
    it(`takes ${form}`, () => {
      const source = program(before, body);
      expect(typescriptValue(source)).toBe(value);
      const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
      expect(halves.result.eval('f', [])).toBe(value);
    });
  }
});
