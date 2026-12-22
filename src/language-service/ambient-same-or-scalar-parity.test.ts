import { describe, expect, it } from 'bun:test';
import { MATH_ARG_SPECS } from '../compiler/ts/lower/math-args.js';
import { VEC_CTOR } from '../compiler/ts/lower/constructors.js';
import { compile } from '../compiler/ts/compile.js';
import { bothHalves, bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';
import type { TypeshadeLanguageService } from './service/types.js';

const SUFFIX = { f32: '', i32: 'i', u32: 'u', f64: 'f64' } as const;
type Elem = keyof typeof SUFFIX;
const ELEMS = Object.keys(SUFFIX) as Elem[];
const SIZES = [2, 3, 4] as const;

const vector = (elem: Elem, n: number): string => `vec${n}${SUFFIX[elem]}`;

const program = (params: readonly string[], body: string): string =>
  `"use typeshade"\nexport function g(${params.map((t, i) => `p${i}: ${t}`).join(', ')}) { return ${body}; }\n`;

const ROW = 'row.shade.ts';

let rowService: TypeshadeLanguageService | undefined;
let rowVersion = 0;

const readRow = (source: string): { compiler: string[]; editor: string[] } => {
  const compiler = compile(source, { fileName: ROW })
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `typeshade ${d.code}: ${d.message}`);
  rowVersion += 1;
  if (rowService === undefined) {
    rowService = createTypeshadeLanguageService({});
    rowService.openDocument(ROW, source);
  } else {
    rowService.updateDocument(ROW, source, rowVersion);
  }
  const editor = rowService
    .getDiagnostics(ROW)
    .map((d) => `${d.source} ${String(d.code)}: ${d.message}`);
  return { compiler, editor };
};

const alike = (source: string): void => {
  const { compiler, editor } = readRow(source);
  expect(editor, source).toEqual(compiler);
};

const sameOrScalarFunctions = Object.entries(MATH_ARG_SPECS)
  .filter(([, spec]) => spec.roles?.[1] === 'sameOrScalar')
  .map(([name]) => name)
  .filter((name) => name !== 'mix');

const pairs = (): [string, string][] => {
  const out: [string, string][] = [];
  for (const head of ELEMS) {
    out.push(...ELEMS.map((e): [string, string] => [head, e]));
    for (const n of [2, 4]) out.push([head, vector('f32', n)], [head, vector('f64', n)]);
  }
  for (const n of SIZES) {
    for (const head of ELEMS) {
      const other = n === 4 ? 2 : 4;
      const first = vector(head, n);
      out.push(...ELEMS.map((e): [string, string] => [first, e]));
      out.push(...ELEMS.map((e): [string, string] => [first, vector(e, n)]));
      out.push([first, vector('f32', other)]);
    }
  }
  return out;
};

describe('a function whose second argument is the first one or a scalar', () => {
  it('is read by both halves from the table of the compiler', () => {
    expect(sameOrScalarFunctions).toEqual(['min', 'max', 'mod']);
  });

  it('takes a vector of f32 with an f32 divisor, as the compiler does', () => {
    bothTake(program(['f32', 'vec2'], 'mod(p1, p0)'));
  });

  it('takes a vector of f64 in min and max, with a vector or a scalar', () => {
    bothTake(program(['vec2f64', 'vec2f64'], 'min(p0, p1)'));
    bothTake(program(['vec3f64', 'f64'], 'max(p0, p1)'));
    bothTake(program(['vec4f64', 'f32'], 'max(p0, p1)'));
  });

  it('keeps the refusals of the compiler', () => {
    const refused: readonly (readonly [string, string])[] = [
      [
        program(['f32', 'vec2'], 'mod(p0, p1)'),
        "typeshade TS8036: mod takes this argument as f32, the first argument's type, or as a scalar f32; got vec2.",
      ],
      [
        program(['vec2f64', 'vec2'], 'min(p0, p1)'),
        'typeshade TS8036: min takes arguments of one type; the first is vec2f64, this one vec2. A vector of f32 is not widened to a vector of doubles — build it with vec2f64(...), or narrow the first argument with vec2(v).',
      ],
      [
        program(['vec2f64', 'vec2'], 'max(p0, p1)'),
        'typeshade TS8036: max takes arguments of one type; the first is vec2f64, this one vec2. A vector of f32 is not widened to a vector of doubles — build it with vec2f64(...), or narrow the first argument with vec2(v).',
      ],
      [
        program(['vec2f64', 'vec2f64'], 'mod(p0, p1)'),
        'typeshade TS8036: mod has no emulated-double form; got vec2f64. On a vector of doubles the pass lowers abs, cos, distance, dot, floor, fract, length, max, min, mix, normalize, round and sin — narrow first, e.g. mod(vec2(v)).',
      ],
    ];
    for (const [source, sentence] of refused) {
      const halves = bothHalves(source);
      expect(halves.compiler, source).toEqual([sentence]);
      expect(halves.editor, source).toEqual([sentence]);
    }
  });

  for (const name of sameOrScalarFunctions) {
    it(`${name} is taken or refused alike over every pair of numeric forms`, () => {
      for (const [a, b] of pairs()) alike(program([a, b], `${name}(p0, p1)`));
    }, 300_000);
  }
});

describe('the copy form and the conversions of a vector constructor', () => {
  it('takes a vector of f64 whole, as the compiler does', () => {
    bothTake(program(['vec2f64'], 'vec2f64(p0)'));
    bothTake(program(['vec4f64'], 'vec4f64(p0)'));
  });

  it('keeps the refusal of a vector of another size', () => {
    const halves = bothHalves(program(['vec3'], 'vec2f64(p0)'));
    expect(halves.compiler).toEqual([
      'typeshade TS8019: Vector constructor component count mismatch.',
    ]);
    expect(halves.editor).toEqual([
      'typeshade TS8019: Vector constructor component count mismatch.',
    ]);
  });

  it('is taken or refused alike over every constructor and every one-argument form', () => {
    const constructors = Object.entries(VEC_CTOR)
      .filter(([, ctor]) => ctor.elem !== 'bool')
      .map(([name]) => name);
    const arguments_ = [...ELEMS, ...SIZES.flatMap((n) => ELEMS.map((e) => vector(e, n)))];
    for (const name of constructors) {
      for (const arg of arguments_) alike(program([arg], `${name}(p0)`));
    }
  }, 300_000);

  it('is taken or refused alike over every composition of components', () => {
    const shapes: Readonly<Record<number, readonly (readonly string[])[]>> = {
      2: [['S', 'S']],
      3: [
        ['S', 'S', 'S'],
        ['V2', 'S'],
        ['S', 'V2'],
      ],
      4: [
        ['S', 'S', 'S', 'S'],
        ['V3', 'S'],
        ['V2', 'S', 'S'],
        ['S', 'V2', 'S'],
        ['S', 'S', 'V2'],
        ['S', 'V3'],
        ['V2', 'V2'],
      ],
    };
    for (const [name, ctor] of Object.entries(VEC_CTOR)) {
      if (ctor.elem === 'bool') continue;
      for (const elem of ELEMS) {
        for (const shape of shapes[ctor.n]!) {
          const types = shape.map((part) => (part === 'S' ? elem : vector(elem, Number(part[1]))));
          alike(program(types, `${name}(${types.map((_, i) => `p${i}`).join(', ')})`));
        }
      }
    }
  }, 300_000);
});
