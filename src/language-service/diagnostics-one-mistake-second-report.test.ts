import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../testing/both-halves.js';

const FS = (declarations: string, body: string): string => `"use typeshade"
${declarations}
@fragment export function fs(): vec4 {
${body}
  return vec4(1.);
}
`;

const FRAME = (body: string): string =>
  FS(
    'class Frame {\n  time: f32;\n  size: vec2;\n}\ndeclare const frame: uniform<Frame>;\ndeclare const ys: uniform<array<f32, 4>>;',
    body,
  );

const STEP_VECTOR = (operator: string): string =>
  `Cannot apply ${operator} to vec3: a vector has no literal to step by. Write the addition out, e.g. v = v + vec3(1., 1., 1.).`;

const ARRAY_METHOD = (name: string): string =>
  `".${name}" is not one of an array's methods here, which are map, forEach, some, every, reduce, fill, findIndex, findLastIndex, indexOf, lastIndexOf, includes and slice() with no argument, which copies it. An array's length is fixed, so a change of length is a loop: "for (const x of xs) { … }".`;

const UNSUPPORTED_STATEMENT = (text: string): string =>
  `Unsupported expression statement "${text}".`;

const READ_ONLY_RESOURCE = 'Cannot assign to "frame" — it is a read-only resource.';

const codesOf = (lines: readonly string[]): string[] => lines.map((line) => line.split(':')[0]!);

describe('one mistake is one sentence beside a refusal that the table did not list (Rules 7.10, 12.7)', () => {
  it('drops TS2356 beside the refusal of ++ and -- on a vector (TS8018)', () => {
    bothRefuse(FS('', '  let a = vec3(1., 1., 1.);\n  a++;'), 'TS8018', STEP_VECTOR('++'));
    bothRefuse(FS('', '  let a = vec3(1., 1., 1.);\n  ++a;'), 'TS8018', STEP_VECTOR('++'));
    bothRefuse(FS('', '  let a = vec3(1., 1., 1.);\n  a--;'), 'TS8018', STEP_VECTOR('--'));
  });

  it('keeps TS2356 on a string that the compiler refuses elsewhere', () => {
    const halves = bothHalves(FS('', '  let s = "a";\n  s++;'));
    expect(codesOf(halves.compiler)).toEqual(['typeshade TS8099']);
    expect(codesOf(halves.editor)).toEqual(['typeshade TS8099', 'typescript 2356']);
  });

  it('drops TS2339 beside the refusal of a method that an array does not have (TS8099)', () => {
    bothRefuse(
      FS('', '  const xs = [1., 2., 3.];\n  xs.reverse();'),
      'TS8099',
      ARRAY_METHOD('reverse'),
    );
    bothRefuse(
      FS('', '  const xs = [1., 2.];\n  const m = xs.map((x) => x).reverse();'),
      'TS8099',
      ARRAY_METHOD('reverse'),
    );
  });

  it('drops TS2339 beside the refusal of a method of a uniform array', () => {
    bothRefuse(FRAME('  ys.sort();'), 'TS8099', ARRAY_METHOD('sort'));
  });

  it('keeps TS2339 for a member that no refusal covers', () => {
    const halves = bothHalves(FS('', '  const s = (1., 2.).nothing;'));
    expect(halves.compiler).toEqual(['typeshade TS8099: Unsupported binary operator.']);
    expect(codesOf(halves.editor)).toEqual(['typeshade TS8099', 'typescript 2339']);
  });

  it('drops TS2540 beside the refusal of a logical assignment to a resource and of a non-null target', () => {
    bothRefuse(FRAME('  frame.time ||= 3;'), 'TS8005', READ_ONLY_RESOURCE);
    bothRefuse(FRAME('  frame.size.x &&= 3.;'), 'TS8005', READ_ONLY_RESOURCE);
    bothRefuse(
      FRAME('  frame.size!.x = 3;'),
      'TS8018',
      'Assignment target must be a name, or a field, component or element of one.',
    );
  });

  it('refuses a write to a const once, in a plain assignment and in a for-of', () => {
    bothRefuse(
      FS('', '  const n = 0.;\n  n = 1.;'),
      'TS8005',
      'Cannot assign to "n" — it is declared with const.',
    );
    bothRefuse(
      FS('', '  const xs = [1., 2.];\n  const n = 0.;\n  for (n of xs) {\n  }'),
      'TS8008',
      'for-of declares one element: `for (const x of xs)` or `for (let x of xs)`.',
    );
  });

  it('drops TS2790 beside the refusal of delete', () => {
    for (const operand of ['o.a', '(o.a)']) {
      const halves = bothHalves(FS('', `  const o = { a: 1. };\n  delete ${operand};`));
      expect(halves.compiler).toEqual([
        'typeshade TS8022: Object literal { a } does not match a known struct.',
        `typeshade TS8099: ${UNSUPPORTED_STATEMENT(`delete ${operand};`)}`,
      ]);
      expect(halves.editor).toEqual(halves.compiler);
    }
  });

  it('drops TS2695 beside the refusal of the comma operator', () => {
    bothRefuse(FS('', '  const c = (1., 2.);'), 'TS8099', 'Unsupported binary operator.');
  });

  it('drops TS1101 and TS2410 beside the refusal of with in a function', () => {
    bothRefuse(FS('', '  with ({}) {}'), 'TS8099', 'Unsupported statement "with ({}) {}".');
  });
});
