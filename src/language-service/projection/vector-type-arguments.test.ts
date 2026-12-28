// Verifies: Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { vectorTypeArgumentsAsShortNames } from './vector-type-arguments.js';

const FS = '@fragment export function fs(): vec4 { return vec4(1.); }';
const program = (body: string): string => `"use typeshade";\n${body}\n${FS}\n`;

const SHORT_NAME = { f32: '', i32: 'i', u32: 'u' } as const;

describe('a vector written with an element type argument (change 0155)', () => {
  for (const n of [2, 3, 4]) {
    for (const element of ['f32', 'i32', 'u32'] as const) {
      const written = `vec${n}<${element}>`;
      const short = `vec${n}${SHORT_NAME[element]}`;
      it(`${written} is taken by both halves in a field, a local, a parameter and a result`, () => {
        const source = program(
          [
            `class S { v: ${written}; }`,
            `function local(): ${written} { const a: ${written} = ${short}(); return a; }`,
            `function param(a: ${written}): ${short} { return a; }`,
          ].join('\n'),
        );
        bothTake(source);
      });
      it(`${written} reads as ${short} in the editor`, () => {
        const source = program(`function f(a: ${written}): ${short} { return a; }`);
        expect(bothTake(source).hover('a: ')).toContain(`(parameter) a: ${short}`);
      });
    }
  }

  it('a vector written with a type argument keeps the arithmetic of the short name', () => {
    bothTake(
      program(
        'function f(a: vec3<f32>, b: vec3): vec3 { return a + b * 2.; }\n' +
          'function g(a: vec2<i32>, b: vec2i): vec2i { return a + b; }',
      ),
    );
  });

  it('an element outside the list is the compiler sentence in both halves, once', () => {
    const sentence = 'typeshade TS8002: vec3<T> T must be f32, i32, u32, or f64.';
    const halves = bothHalves(program('function f(a: vec3<bool>): f32 { return 1.; }'));
    expect(halves.compiler).toEqual([sentence]);
    expect(halves.editor.filter((line) => line.startsWith('typeshade '))).toEqual([sentence]);
  });

  it('keeps the length of the text, so no position moves', () => {
    const source = 'let a: vec3< i32 >, b: array<vec4<f32>, 2>, c: vec3<Foo>';
    const out = vectorTypeArgumentsAsShortNames(source);
    expect(out).toHaveLength(source.length);
    expect(out.replace(/\s+/g, ' ')).toBe('let a: vec3i , b: array<vec4 , 2>, c: vec3<Foo>');
  });

  it('keeps the argument of a vector name that the module declares as generic', () => {
    const text = '"use typeshade";\nexport class vec3<T> { q: T }\nlet a: vec3<f32>;';
    expect(vectorTypeArgumentsAsShortNames(text)).toBe(text);
  });
});
