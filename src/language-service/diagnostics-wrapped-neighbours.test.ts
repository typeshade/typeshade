import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse } from '../testing/both-halves.js';
import { MODULE, OPERAND, PLACES, WRAPPINGS } from './diagnostics-wrapped-fixtures.js';

const SIZES = 'Vectors must have the same size.';

const REFUSED_PLACES: Readonly<Record<string, string>> = {
  'a declaration': `Type mismatch: cannot let/const a vec2 and vec3. ${SIZES}`,
  'a return': 'Function "fs_f" return type mismatch: declared vec2, got vec3.',
  'an arrow body': 'Function "fs_f" return type mismatch: declared vec2, got vec3.',
  'an argument': 'Argument 1 of "g" type mismatch.',
  'an array element':
    'array<vec2, 2> element 0 must be vec2, got vec3. There is no implicit conversion; cast it.',
  'an assignment': `Type mismatch: cannot assign vec3 to vec2. ${SIZES}`,
  'a branch of a conditional': 'Ternary arm type mismatch: vec3 vs vec2.',
  'a field initializer': `Type mismatch: cannot assign vec3 to vec2. ${SIZES}`,
  'a parameter default of a top-level function':
    'The default for "x" is vec3, and the parameter is vec2.',
  'an array default of a top-level function':
    'array<vec2, 1> element 0 must be vec2, got vec3. There is no implicit conversion; cast it.',
};

const codesOf = (lines: readonly string[]): string[] => lines.map((line) => line.split(':')[0]!);

const REFUSED_WRAPPINGS = ['plain', 'parenthesized', 'doubly parenthesized', 'non-null'];

describe('a wrong size in each place of a value is refused once, however it is wrapped (Rule 12.7)', () => {
  for (const [placeName, sentence] of Object.entries(REFUSED_PLACES)) {
    describe(placeName, () => {
      for (const wrappingName of REFUSED_WRAPPINGS) {
        it(`refuses a vec3 for a vec2 ${wrappingName}`, () => {
          const place = PLACES[placeName]!;
          const wrapped = WRAPPINGS[wrappingName]!(place.operand ?? OPERAND, 'vec2');
          bothRefuse(place.source(wrapped, 'vec2'), 'TS8003', sentence);
        });
      }
    });
  }

  it('reports a vec3 for a vec2 in the default of a local function in the editor only', () => {
    for (const name of [
      'a parameter default of a local arrow',
      'a parameter default of a function expression',
      'a parameter default of a nested function declaration',
      'an array default of a local arrow',
    ]) {
      for (const wrappingName of REFUSED_WRAPPINGS) {
        const place = PLACES[name]!;
        const wrapped = WRAPPINGS[wrappingName]!(OPERAND, 'vec2');
        const halves = bothHalves(place.source(wrapped, 'vec2'));
        expect(halves.compiler).toEqual([]);
        expect(codesOf(halves.editor)).toEqual(['typescript 2322']);
      }
    }
    const plain = bothHalves(MODULE('', '  const f = (x: vec2 = v) => x;'));
    expect(plain.compiler).toEqual([]);
    expect(codesOf(plain.editor)).toEqual(['typescript 2322']);
  });

  it('reports a default of the wrong type in a local arrow in the editor only', () => {
    const rows: readonly [string, string][] = [
      ['vec2', 'vec3(1.)'],
      ['vec3i', 'vec3(1.)'],
      ['vec3', 'vec2(1.)'],
      ['vec2', '(v * 2.) as vec3'],
    ];
    for (const [type, value] of rows) {
      const halves = bothHalves(MODULE('', `  const f = (x: ${type} = ${value}) => x;`));
      expect(halves.compiler, value).toEqual([]);
      expect(halves.editor, value).toHaveLength(1);
      expect(halves.editor[0], value).toMatch(/^typescript 2(322|740): /);
    }
  });

  it('refuses a cast of a vec3 to a vec2 and pins the editor list', () => {
    const source = MODULE('', '  const a = (v * 2.) as vec2;');
    const halves = bothHalves(source);
    const refusal =
      'typeshade TS8003: "as" states a type, it does not convert: "(v * 2.) as vec2" is vec3, not vec2. Write vec2(...) to convert, or drop the "as".';
    expect(halves.compiler).toEqual([refusal]);
    expect(halves.editor).toEqual([
      "typescript 2352: Conversion of type 'number' to type 'vec2' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.",
      refusal,
    ]);
  });
});

describe('the filters that reach a wrapped operation stay narrow (Rule 12.7)', () => {
  it('refuses a comparison of two sizes beside ===', () => {
    for (const wrapped of ['v * 2.', '(v * 2.)', '((v * 2.))']) {
      bothRefuse(
        MODULE('', `  const b = all(${wrapped} === vec2(1.));`),
        'TS8003',
        `Type mismatch: cannot compare vec3 and vec2. ${SIZES}`,
      );
    }
  });

  it('refuses a comparison of two sizes beside <', () => {
    bothRefuse(
      MODULE('', '  const b = all((v * 2.) < vec2(1.));'),
      'TS8003',
      `Type mismatch: cannot compare vec3 and vec2. ${SIZES}`,
    );
  });

  it('refuses dot of a wrapped operation and a vec2', () => {
    bothRefuse(
      MODULE('', '  const d = dot((v * 2.), vec2(1.));'),
      'TS8036',
      'dot takes arguments of one type; the first is vec3, this one vec2. Give the vectors one size.',
    );
  });

  it('keeps the TypeScript report of an index that is no number', () => {
    const halves = bothHalves(MODULE('', '  const c = (v * 2.)["x"];'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(/^typeshade TS8099: A string has no GPU representation/);
    expect(halves.editor.map((line) => line.split(':')[0])).toEqual([
      'typescript 7053',
      'typeshade TS8099',
    ]);
  });

  it('keeps the TypeScript report of an array element that is a scalar', () => {
    const halves = bothHalves(MODULE('', '  const xs: array<vec3, 2> = [v * 2., 1.];'));
    expect(halves.compiler).toEqual([
      'typeshade TS8003: array<vec3, 2> element 1 must be vec3, got f32. There is no implicit conversion; cast it.',
    ]);
    expect(halves.editor.map((line) => line.split(':')[0])).toEqual([
      'typescript 2322',
      'typeshade TS8003',
    ]);
  });

  it('keeps the TypeScript report of an argument literal that misses a field', () => {
    const declarations =
      'class C {\n  a: f32 = 1.;\n  b: f32 = 2.;\n  m(): f32 {\n    return this.a;\n  }\n}\nfunction g(c: C): f32 {\n  return c.a;\n}';
    const halves = bothHalves(MODULE(declarations, '  const r = g({ a: 1. });'));
    expect(halves.compiler).toEqual(['typeshade TS8010: Missing field "b" for struct C.']);
    expect(halves.editor.map((line) => line.split(':')[0])).toEqual([
      'typescript 2345',
      'typeshade TS8010',
    ]);
  });

  it('keeps the TypeScript report of an argument literal with a field of the wrong type', () => {
    const declarations =
      'class C {\n  a: f32 = 1.;\n  b: f32 = 2.;\n  m(): f32 {\n    return this.a;\n  }\n}\nfunction g(c: C): f32 {\n  return c.a;\n}';
    const halves = bothHalves(MODULE(declarations, '  const r = g({ a: vec2(1.), b: 2. });'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.editor.map((line) => line.split(':')[0])).toEqual([
      'typeshade TS8003',
      'typescript 2322',
    ]);
  });

  it('refuses a `_` read as a value in a for once', () => {
    const halves = bothHalves(MODULE('', '  for (let i = 0; i < 2; i = _ + 1) {\n    i++;\n  }'));
    expect(halves.compiler).toEqual(['typeshade TS8022: Unknown identifier "_".']);
    expect(halves.editor).toEqual(halves.compiler);
  });
});
