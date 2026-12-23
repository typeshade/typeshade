import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from '../../core/backends/glsl.js';
import { bothTake } from '../../testing/both-halves.js';
import { LEVELS, wgslAt } from '../../testing/direct-form.js';
import { takesAsTypeScript } from '../../testing/typescript-value.js';

const LOOP =
  'let s = 0.; for (let i = 0; i < 9; i++) { s = s + v; if (s > 3.) { return s; } } return s;';

const BOX =
  'class Box {\nconstructor(public a: f32) {}\n' +
  `get(): f32 { const v = this.a; ${LOOP} }\nstatic st(v: f32): f32 { ${LOOP} }\n}\n`;

const FORMS: readonly (readonly [
  kind: string,
  taken: string,
  declaration: string,
  result: string,
])[] = [
  [
    'a class',
    'Box_get',
    'class Box_get { constructor(public a: f32) {} }',
    'vec4(new Box_get(w).a)',
  ],
  [
    'a class, beside a static method',
    'Box_st',
    'class Box_st { constructor(public a: f32) {} }',
    'vec4(new Box_st(w).a)',
  ],
  ['a const', 'Box_get', 'const Box_get: vec3 = vec3(1., 2., 3.);', 'vec4(Box_get, w)'],
  ['a module variable', 'Box_get', 'let Box_get: f32 = 1.;', 'vec4(Box_get, w, 0., 1.)'],
  ['an override', 'Box_get', 'declare const Box_get: override<f32>;', 'vec4(Box_get * w)'],
  ['a binding', 'Box_get', 'declare const Box_get: uniform<vec4>;', 'Box_get * w'],
];

const fragment = (declaration: string, result: string): string =>
  `"use typeshade";\n${declaration}\n${BOX}` +
  '@fragment export function fs(uv: location<0, vec2>): vec4 {\n' +
  `const w = new Box(uv.x).get() + Box.st(uv.y);\nreturn ${result};\n}\n`;

const repeated = (names: readonly string[]): string[] =>
  names.filter((n, i) => names.indexOf(n) !== i);

describe('a declaration keeps its name beside a method emitted under it (issue 2645, Rule 3.2)', () => {
  for (const [kind, taken, declaration, result] of FORMS) {
    it(`${kind}: no target declares one name twice`, () => {
      const halves = bothTake(fragment(declaration, result));
      for (const level of LEVELS) {
        const names = [
          ...wgslAt(halves, level).matchAll(
            /^(?:@.*\) )?(?:fn|struct|const|override|var(?:<[^>]*>)?) (\w+)/gm,
          ),
        ].map((m) => m[1]!);
        expect(names.length).toBeGreaterThan(3);
        expect(names.some((n) => n.startsWith(taken))).toBe(true);
        expect(repeated(names)).toEqual([]);
      }
      expect(emitGlslModule(halves.result.module!, 'fragment')).toContain(`${taken}`);
    });
  }

  it('spells the method anew in both targets, and the class as written', () => {
    const { result } = bothTake(fragment(FORMS[0]![2], FORMS[0]![3]));
    expect(result.wgsl).toContain('struct Box_get {');
    expect(result.wgsl).toMatch(/fn Box_get_\(/);
    const glsl = emitGlslModule(result.module!, 'fragment');
    expect(glsl).toMatch(/float Box_get_\w+\(/);
    expect(glsl).not.toMatch(/float Box_get\(/);
    expect(result.module!.funcs.map((f) => f.name)).toContain('Box_get');
  });

  it('gives the value TypeScript gives', () => {
    takesAsTypeScript(
      `"use typeshade";\nclass Box_get { constructor(public a: f32) {} }\n${BOX}` +
        'export function h(x: f32): f32 { return new Box(x).get() + new Box_get(x).a; }\n',
      'h',
      [2.5],
      7.5,
    );
  });

  it('keeps the name of a method that nothing else has', () => {
    expect(bothTake(fragment('', 'vec4(w)')).result.wgsl).toMatch(/fn Box_get\(/);
  });
});
