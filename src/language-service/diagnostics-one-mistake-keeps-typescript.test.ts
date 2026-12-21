import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../testing/both-halves.js';

const FS = (declarations: string, body: string): string => `"use typeshade"
${declarations}
@fragment export function fs(): vec4 {
${body}
  return vec4(1.);
}
`;

const CLASS_S = 'class S {\n  a: f32;\n  len(): f32 {\n    return this.a;\n  }\n}';

const CLASS_R =
  'class S {\n  a: f32 = 1.;\n  readonly r: f32 = 2.;\n}\nfunction k(x: f32): f32 {\n  return x;\n}';

const NO_TYPO = "typescript 2339: Property 'typo' does not exist on type 'S'.";
const NO_READ_ONLY = "typescript 2540: Cannot assign to 'r' because it is a read-only property.";

const refusedBeside = (source: string, refusals: readonly string[], typescript: string): void => {
  const halves = bothHalves(source);
  expect(halves.compiler).toEqual(refusals);
  expect(halves.editor).toEqual([...refusals, typescript]);
};

describe('a TypeScript report of a mistake that the refusal does not name stays (Rules 7.10, 12.7)', () => {
  const declared = '  let s: S = { a: 1. };\n';

  it('keeps TS2339 for a typo inside an expression that the compiler refuses', () => {
    refusedBeside(
      FS(CLASS_S, `${declared}  const z = typeof s.typo;`),
      ['typeshade TS8099: Unsupported expression "typeof s.typo".'],
      NO_TYPO,
    );
    refusedBeside(
      FS(CLASS_S, `${declared}  void s.typo;`),
      ['typeshade TS8099: Unsupported expression statement "void s.typo;".'],
      NO_TYPO,
    );
    refusedBeside(
      FS(CLASS_S, `${declared}  const z = delete s.typo;`),
      ['typeshade TS8099: Unsupported expression "delete s.typo".'],
      NO_TYPO,
    );
    refusedBeside(
      FS(CLASS_S, `${declared}  delete s.typo;`),
      ['typeshade TS8099: Unsupported expression statement "delete s.typo;".'],
      NO_TYPO,
    );
  });

  it('keeps TS2339 for a typo of an array method', () => {
    const halves = bothHalves(FS('', '  const xs = [1., 2.];\n  xs.revrse();'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(/^typeshade TS8099: Method calls are not supported here/);
    expect(halves.editor).toEqual([
      halves.compiler[0],
      "typescript 2339: Property 'revrse' does not exist on type 'array<f32, 2>'.",
    ]);
  });

  it('keeps TS2540 for a read-only field written inside an expression that the compiler refuses', () => {
    const declared = '  let s: S = { a: 1., r: 2. };\n';
    refusedBeside(
      FS(CLASS_R, `${declared}  k(s.r = 3.);`),
      ['typeshade TS8099: Unsupported binary operator.'],
      NO_READ_ONLY,
    );
    refusedBeside(
      FS(CLASS_R, `${declared}  s.r = 3., s.a = 1.;`),
      ['typeshade TS8099: Unsupported expression statement "s.r = 3., s.a = 1.;".'],
      NO_READ_ONLY,
    );
  });

  it('drops TS2540 beside the refusal of a logical assignment, on a field and on a uniform', () => {
    const declared = '  let s: S = { a: 1., r: 2. };\n';
    const field = bothHalves(FS(CLASS_R, `${declared}  s.r ||= 3.;`));
    expect(field.compiler).toEqual([
      'typeshade TS8005: Cannot assign to "s.r" — "r" is readonly, so only the constructor of "S" may assign it.',
    ]);
    expect(field.editor).toEqual(field.compiler);
    const uniform = bothHalves(
      FS(
        'class Frame {\n  time: f32;\n  size: vec2;\n}\ndeclare const frame: uniform<Frame>;',
        '  frame.time ||= 3;',
      ),
    );
    expect(uniform.compiler).toEqual([
      'typeshade TS8005: Cannot assign to "frame" — it is a read-only resource.',
    ]);
    expect(uniform.editor).toEqual(uniform.compiler);
  });

  it('keeps TS2339 for a member that no refusal names', () => {
    const declarations =
      'class Frame {\n  time: f32;\n  size: vec2;\n}\ndeclare const frame: uniform<Frame>;\nclass O {\n  a: f32 = 1.;\n}';
    const setup =
      '  const v = vec3(1., 2., 3.);\n  const arr = [1., 2.];\n  const o = { a: 1. };\n';
    const bodies = [
      'v.nothing;',
      'v.nothing + 1.;',
      'v.nothing ? 1. : 2.;',
      'arr.nothing;',
      'v.x.nothing;',
      'frame.nothing ||= 3;',
      'arr.nothing(1.);',
      'delete o.nothing;',
      'arr.reverse(arr.nothing);',
      'with (o.nothing) {}',
    ];
    for (const body of bodies) {
      const halves = bothHalves(FS(declarations, setup + '  ' + body));
      expect(halves.compiler, body).toHaveLength(1);
      expect<unknown>(halves.editor.slice(0, 1), body).toEqual(halves.compiler);
      expect(halves.editor, body).toHaveLength(2);
      expect(halves.editor[1], body).toMatch(
        /^typescript 2339: Property 'nothing' does not exist on type /,
      );
    }
  });

  it('keeps TS2339 beside a write that the compiler refuses in the same statement', () => {
    const declarations =
      'class Frame {\n  time: f32;\n  size: vec2;\n}\ndeclare const frame: uniform<Frame>;';
    const halves = bothHalves(FS(declarations, '  frame.time = 3, frame.nothing;'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.editor.map((line) => line.split(':')[0])).toEqual([
      'typeshade TS8099',
      'typescript 2540',
      'typescript 2339',
    ]);
  });
});
