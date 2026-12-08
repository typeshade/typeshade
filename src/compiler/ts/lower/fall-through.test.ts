import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const SENTENCE = (name: string, type: string): string =>
  `Function "${name}" returns ${type} but a path reaches the end of its body without a "return". Return a value on every path.`;

const program = (body: string, type = 'f32', params = 'x: f32'): string =>
  `"use typeshade";\nexport function f(${params}): ${type} { ${body} }\n`;

describe('a function whose result type is not void reaches the end of its body', () => {
  it('is refused by the front end, with one diagnostic in both halves', () => {
    const halves = bothRefuse(program('if (x > 0.) return 1.;'), 'TS8021', SENTENCE('f', 'f32'));
    expect(halves.result.wgsl).toBeUndefined();
  });

  it.each([
    ['an empty body', ''],
    ['a loop that returns on one path', 'for (let i = 0; i < 4; i++) { if (x > 1.) return x; }'],
    ['an if with no else', 'if (x > 0.) { return 1.; } else if (x < 0.) { return 2.; }'],
  ])('%s', (_name, body) => {
    bothRefuse(program(body), 'TS8021', SENTENCE('f', 'f32'));
  });

  it('names the result type of a vector', () => {
    bothRefuse(program('if (x > 0.) return vec3(1.);', 'vec3'), 'TS8021', SENTENCE('f', 'vec3'));
  });

  it('refuses a function that is not exported', () => {
    bothRefuse(
      `"use typeshade";\nfunction g(x: f32): f32 { if (x > 0.) return 1.; }\nexport function f(x: f32): f32 { return g(x); }\n`,
      'TS8021',
      SENTENCE('g', 'f32'),
    );
  });

  it.each([
    ['both arms return', 'if (x > 0.) { return 1.; } else { return 2.; }'],
    ['a switch with a default', 'switch (i32(x)) { case 1: return 1.; default: return 2.; }'],
    ['a return at the end', 'if (x > 0.) { return 1.; } return 2.;'],
  ])('takes %s', (_name, body) => {
    bothTake(program(body));
  });

  it('takes a statement after a return, since every path returns', () => {
    bothTake(program('return x; const z = 1.;'));
    bothTake(program('if (x > 0.) { return 1.; } else { return 2.; } const z = 1.;'));
  });

  it.each([
    ['an infinite for that returns', 'for (;;) { return x; }'],
    ['an infinite while that returns', 'while (true) { return x; }'],
    ['an infinite while that returns on a path', 'while (true) { if (x > 1.) { return x; } }'],
    [
      'an infinite while with a break only in an inner loop',
      'while (true) { for (let i = 0; i < 2; i++) { if (x > 1.) { break; } } return x; }',
    ],
  ])('takes %s, and the emit leaves the loop with no condition', (_name, body) => {
    const halves = bothTake(program(body));
    expect(halves.result.wgsl).toMatch(/for \(var _w: i32 = 0; ; _w = \(_w \+ 1\)\) \{/);
    expect(halves.result.wgsl).not.toMatch(/; true;/);
    expect(halves.result.glsl?.fragment ?? halves.result.glsl?.vertex ?? '').not.toMatch(/; true;/);
  });

  it('takes the infinite loop once a return follows it', () => {
    bothTake(program('for (;;) { return x; } return x;'));
  });

  it.each([
    ['an infinite for with a break', 'for (;;) { if (x > 1.) { break; } return x; }'],
    ['an infinite while with a break', 'while (true) { if (x > 1.) { break; } return x; }'],
  ])('refuses %s, since a path leaves the loop', (_name, body) => {
    bothRefuse(program(body), 'TS8021', SENTENCE('f', 'f32'));
  });

  it('takes an optional result that falls through, and a void function', () => {
    bothTake(program('if (x > 0.) return 1.;', 'f32 | undefined'));
    bothTake(`"use typeshade";\nexport function f(x: f32): void { if (x > 0.) return; }\n`);
  });

  it('takes a fragment that discards on one path and returns on the other', () => {
    bothTake(
      `"use typeshade";\n@fragment export function fs(p: builtin<"position">): vec4 { if (p.x > 1.) { discard; } return vec4(1.); }\n`,
    );
  });

  it('keeps the sentence in the editor with no TS2366 beside it', () => {
    const halves = bothHalves(program('if (x > 0.) return 1.;'));
    expect(halves.editor.some((line) => line.startsWith('typescript 2366'))).toBe(false);
  });

  it('keeps the sentence of a function that holds no other error', () => {
    const halves = bothHalves(
      `"use typeshade";\nfunction g(x: f32): f32 { if (x > 0.) { return x; } }\nexport function h(x: f32): f32 { return g(x) + undefinedName; }\n`,
    );
    const want = [
      `typeshade TS8021: ${SENTENCE('g', 'f32')}`,
      'typeshade TS8022: Unknown identifier "undefinedName".',
    ];
    expect(halves.compiler).toEqual(want);
    expect(halves.editor).toEqual(want);
  });

  it('drops the sentence of a function that holds the refused statement', () => {
    const halves = bothHalves(
      `"use typeshade";\nexport function h(x: f32): f32 { return undefinedName; }\n`,
    );
    expect(halves.compiler).toEqual(['typeshade TS8022: Unknown identifier "undefinedName".']);
    expect(halves.editor).toEqual(halves.compiler);
  });
});
