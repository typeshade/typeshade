import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { analyzeSourceFile, createTypeshadeLanguageServiceWith } from '../service.js';
import { shader, UNCALLED } from './trial-fixtures.js';

const repeated = (count: number, write: (name: string) => string): string =>
  Array.from({ length: count }, (_, index) => write(`g${String(index)}`)).join('\n');

function readingOf(
  declarations: string,
  body = UNCALLED,
): { analyses: number; reported: readonly number[] } {
  let analyses = 0;
  const service = createTypeshadeLanguageServiceWith({}, (...seam) => {
    analyses++;
    return analyzeSourceFile(...seam);
  });
  const source = shader(declarations, body);
  expect(compile(source).diagnostics).toEqual([]);
  service.openDocument('/a.shade.ts', source);
  const lines = service.getDiagnostics('/a.shade.ts').map(({ range }) => range.start.line);
  return { analyses, reported: [...new Set(lines)] };
}

const linesFrom = (first: number, last: number): readonly number[] =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);

describe('the work of the trial of one document (Rule 12.7)', () => {
  it('is no analysis when TypeScript reports nothing about a type parameter', () => {
    expect(readingOf('function e<T extends f32 | vec2>(f: T): T { return f; }').analyses).toBe(1);
  });

  it('is no analysis when the program calls each generic', () => {
    const one = 'function e<T extends f32 | vec2>(f: T): T { return f * 2.; }';
    expect(readingOf(one, 'return vec4(e(uv), 1., 1.);')).toEqual({ analyses: 1, reported: [] });
  });

  it('is one analysis when each generic breaks a helper', () => {
    const helper = `class K { static k<T extends f32 | vec2>(f: T): T { const s = f as f32; return f; } }
function one(): f32 { return K.k(1.); }
`;
    const callers = repeated(
      12,
      (name) => `function ${name}<T extends f32 | vec2>(f: T): T { return K.k(f * 2.); }`,
    );
    expect(readingOf(helper + callers)).toEqual({ analyses: 2, reported: linesFrom(3, 14) });
  });

  it('is one analysis when an error belongs to no generic', () => {
    const helper = 'function k<T extends f32 | vec2>(f: T): mat2x2<T> { return f; }\n';
    const callers = repeated(
      12,
      (name) => `function ${name}<T extends f32 | vec2>(f: T): T { k(f); return f * 2.; }`,
    );
    expect(readingOf(helper + callers)).toEqual({ analyses: 2, reported: linesFrom(1, 13) });
  });

  const NAMES = 'type N = f32 | i32 | u32 | vec2 | vec3 | vec4 | vec2i | vec3i';
  const pair = (name: string): string =>
    `function ${name}<T extends N, U extends N>(f: T, g: U): T { return f * f; }`;

  it('is 64 combinations of members for one generic', () => {
    expect(readingOf(`${NAMES};\n${pair('e')}`)).toEqual({ analyses: 2, reported: [] });
    expect(readingOf(`${NAMES} | f32;\n${pair('e')}`)).toEqual({ analyses: 2, reported: [] });
    expect(readingOf(`${NAMES} | vec4i;\n${pair('e')}`)).toEqual({ analyses: 1, reported: [2] });
    const all =
      'f32 | i32 | u32 | f64 | vec2 | vec3 | vec4 | vec2i | vec3i | vec4i | vec2u | vec3u | vec4u';
    const five = 'f32 | i32 | u32 | vec2 | vec3';
    const past = `function e<T extends ${all}, U extends ${five}>(f: T, g: U): T { return f * f; }`;
    expect(readingOf(past)).toEqual({ analyses: 1, reported: [1] });
  });

  it('is 256 combinations of members together, the generics with the fewest first', () => {
    const one = 'function e<T extends f32 | vec2>(f: T): T { return f * 2.; }';
    expect(readingOf(`${NAMES};\n${repeated(4, pair)}`).reported).toEqual([]);
    expect(readingOf(`${NAMES};\n${repeated(4, pair)}\n${one}`)).toEqual({
      analyses: 2,
      reported: [5],
    });
  });
});
