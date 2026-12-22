// Verifies: Rule 6.10
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { NO_LIBRARY_WARNING, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  const vec2 = (x: number, y: number): { x: number; y: number } => ({ x, y });
  new Function('exports', 'f32', 'vec2', js)(exports, Math.fround, vec2);
  return exports['f']!();
}

const program = (body: string): string =>
  '"use typeshade"\n' +
  'class P { x: f32 = 0.; bump(): void { this.x += 1.; } }\n' +
  'function setX(p: P): void { p.x = 7.; }\n' +
  'function sum(v: vec2): f32 { return v.x + v.y; }\n' +
  `export function f(): f32 {\n${body}\n}\n` +
  '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
  '  return vec4(f(), 0., 0., 1.);\n}\n';

const CONST_WRITE = 'Cannot assign to "a" — it is declared with const.';

describe('a whole write to a const after a write to its component (issue #2454, Rule 6.10)', () => {
  const refused: readonly (readonly [string, string])[] = [
    ['an assignment', 'const a = vec2(1., 2.);\na.x = 3.;\na = vec2(7., 7.);\nreturn a.x;'],
    [
      'a compound assignment',
      'const a = vec2(1., 2.);\na.x = 3.;\na += vec2(7., 7.);\nreturn a.x;',
    ],
    [
      'an assignment after a component ++',
      'const a = vec2(1., 2.);\na.x++;\na = vec2(7., 7.);\nreturn a.x;',
    ],
    [
      'a destructuring assignment',
      'const a = vec2(1., 2.);\nlet b = vec2(0., 0.);\na.x = 3.;\n[a, b] = [b, a];\nreturn a.x;',
    ],
    [
      'an assignment in a loop',
      'const a = vec2(1., 2.);\nfor (let i = 0; i < 2; i++) {\n  a.y += 1.;\n  a = vec2(9., 9.);\n}\n' +
        'return a.x;',
    ],
    [
      'an assignment in the update of a for loop',
      'const a = vec2(1., 2.);\na.x = 3.;\nfor (let i = 0; i < 2; a = vec2(9., 9.)) {\n  i++;\n}\nreturn a.x;',
    ],
    [
      'an assignment in a local function',
      'const a = vec2(1., 2.);\n' +
        'const k = (): f32 => { a.x = 3.; a = vec2(7., 7.); return a.x; };\nreturn k();',
    ],
    [
      'an assignment in a local function after a component write of the body',
      'const a = vec2(1., 2.);\na.x = 3.;\n' +
        'const k = (): f32 => { a = vec2(7., 7.); return a.x; };\nreturn k();',
    ],
    [
      'an assignment in a literal method',
      'const a = vec2(1., 2.);\n' +
        'const o = { m(): f32 { a.x = 3.; a = vec2(7., 7.); return a.x; } };\nreturn o.m();',
    ],
    [
      'an assignment to an object after a method call that changes it',
      'const a = new P();\na.bump();\na = new P();\nreturn a.x;',
    ],
  ];
  const nullish = 'Cannot assign to "a": it is a const.';
  const nullishRefused: readonly (readonly [string, string])[] = [
    [
      'a ??= after a component write',
      'const a: P | undefined = new P();\nif (a !== undefined) {\n  a.x = 3.;\n}\na ??= new P();\nreturn 1.;',
    ],
    [
      'a ??= in a local function after a component write',
      'const a: P | undefined = new P();\n' +
        'const k = (): f32 => { if (a !== undefined) { a.x = 3.; } a ??= new P(); return 1.; };\n' +
        'return k();',
    ],
  ];
  for (const [form, body] of nullishRefused) {
    it(`refuses ${form} in both halves`, () => {
      bothRefuse(program(body), 'TS8005', nullish);
    });
  }

  for (const [form, body] of refused) {
    it(`refuses ${form} in both halves`, () => {
      bothRefuse(program(body), 'TS8005', CONST_WRITE);
    });
  }

  const taken: readonly (readonly [string, string])[] = [
    ['writes to components', 'const a = vec2(1., 2.);\na.x = 3.;\na.y += 1.;\nreturn a.x + a.y;'],
    [
      'a component write in a loop',
      'const a = vec2(1., 2.);\nfor (let i = 0; i < 2; i++) {\n  a.y += 1.;\n}\nreturn a.y;',
    ],
    [
      'a component write in a local function',
      'const a = vec2(1., 2.);\nconst k = (): f32 => { a.x = 3.; return a.x; };\nreturn k() + a.x;',
    ],
    [
      'a component write in a literal method',
      'const a = vec2(1., 2.);\nconst o = { m(): f32 { a.y++; return a.y; } };\nreturn o.m() + a.y;',
    ],
    [
      'a component write, then the const passed as an argument',
      'const a = vec2(1., 2.);\na.x = 5.;\nreturn sum(a);',
    ],
    [
      'a method call and a function that write the const object',
      'const a = new P();\na.bump();\nsetX(a);\na.x += 1.;\nreturn a.x;',
    ],
    [
      'a whole write to a let after a component write',
      'let a = vec2(1., 2.);\na.x = 3.;\na = vec2(a.x + 4., 7.);\nreturn a.x;',
    ],
  ];
  for (const [form, body] of taken) {
    it(`takes ${form}, as TypeScript does`, () => {
      const source = program(body);
      const halves = bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] });
      expect(halves.result.eval('f', [])).toBe(typescriptValue(source));
    });
  }
});
