// Verifies: Rule 12.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.7, Rule 2.1 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { diagnosticsOf } from './diagnostics-fixtures.js';

describe("a GLSL or HLSL name in a construct the compiler refused is the compiler's sentence (#218)", () => {
  interface Name {
    readonly written: string;
    readonly twin: string;
    readonly expression?: string;
    readonly statement: string;
  }
  const names: Readonly<Record<string, Name>> = {
    'a callee that truncates': {
      written: 'fmod',
      twin: 'export function f(): f32 {\n  return fmod(1., 2.);\n}\n',
      expression: 'fmod(1., 2.)',
      statement: 'const v = fmod(1., 2.);',
    },
    'a callee with no name of its own to guess': {
      written: 'lerp',
      twin: 'export function f(): f32 {\n  return lerp(1., 2., 0.5);\n}\n',
      expression: 'lerp(1., 2., 0.5)',
      statement: 'const v = lerp(1., 2., 0.5);',
    },
    'a built-in value read': {
      written: 'gl_FragCoord',
      twin: '@fragment export function f(): vec4 {\n  return vec4(gl_FragCoord.x);\n}\n',
      expression: 'gl_FragCoord.x',
      statement: 'const v = gl_FragCoord.x;',
    },
    'a built-in value written': {
      written: 'gl_Position',
      twin: '@vertex export function f(): vec4 {\n  gl_Position = vec4(0.);\n  return vec4(0.);\n}\n',
      statement: 'gl_Position = vec4(0.);',
    },
    'an address space': {
      written: 'groupshared',
      twin: 'export function f(a: groupshared<f32>): f32 {\n  return 1.;\n}\n',
      statement: 'const t: groupshared<f32> = 1.;',
    },
  };
  const expressionIn: Readonly<Record<string, (x: string) => string>> = {
    'a list as const in a function body': (x) =>
      `export function f(): f32 {\n  const w = [${x}, 1.] as const;\n  return 1.;\n}\n`,
    'a for…of over a list': (x) =>
      `export function f(): f32 {\n  let s = 0.;\n  for (const v of [${x}]) {\n    s += v;\n  }\n  return s;\n}\n`,
    'an object spread': (x) =>
      `export function f(): f32 {\n  const o = { ...{ p: ${x} } };\n  return 1.;\n}\n`,
    'a typeof': (x) => `export function f(): f32 {\n  const t = typeof ${x};\n  return 1.;\n}\n`,
    'a delete': (x) =>
      `export function f(): f32 {\n  const o = { p: 1. };\n  delete o.p, ${x};\n  return 1.;\n}\n`,
    'a new Map': (x) =>
      `export function f(): f32 {\n  const m = new Map([[1, ${x}]]);\n  return 1.;\n}\n`,
  };
  const statementIn: Readonly<Record<string, (s: string) => string>> = {
    'a try block': (s) =>
      `export function f(): f32 {\n  try {\n    ${s}\n  } catch (e) {\n  }\n  return 1.;\n}\n`,
    'a catch block': (s) =>
      `export function f(): f32 {\n  try {\n  } catch (e) {\n    ${s}\n  }\n  return 1.;\n}\n`,
    'a finally block': (s) =>
      `export function f(): f32 {\n  try {\n  } finally {\n    ${s}\n  }\n  return 1.;\n}\n`,
    "a labelled loop's body": (s) =>
      `export function f(): f32 {\n  outer: for (let i = 0; i < 2; i++) {\n    ${s}\n    continue outer;\n  }\n  return 1.;\n}\n`,
  };

  const header = '"use typeshade"\n';
  const sorted = (lines: readonly string[]): string[] => [...lines].sort();
  const compiled = (source: string): string[] =>
    compile(source)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => `${d.code} ${d.message} @${source.slice(d.start, d.start + d.length)}`);
  const shownAt = (source: string): string[] =>
    diagnosticsOf(source).map(
      (d) =>
        `${d.source} ${String(d.code)} ${d.message} @${source.slice(d.span.start, d.span.start + d.span.length)}`,
    );
  const said = (name: Name): string => {
    const errors = compiled(header + name.twin);
    expect(errors, name.written).toHaveLength(1);
    return errors[0]!;
  };

  const around: [string, string, string, () => string][] = [];
  for (const [kind, name] of Object.entries(names)) {
    if (name.expression !== undefined) {
      for (const [construct, make] of Object.entries(expressionIn)) {
        around.push([kind, construct, name.written, () => make(name.expression!)]);
      }
    }
    for (const [construct, make] of Object.entries(statementIn)) {
      around.push([kind, construct, name.written, () => make(name.statement)]);
    }
  }
  for (const [kind, construct, written, program] of around) {
    it(`${kind}, in ${construct}: the compiler's refusal of it, and its sentence for the name`, () => {
      const source = header + program();
      const name = names[kind]!;
      const sentence = said(name);
      const refusal = compiled(source);
      expect(refusal.length, source).toBeGreaterThan(0);
      expect(refusal, source).not.toContain(sentence);
      const editor = shownAt(source);
      expect(sorted(editor.filter((line) => line.startsWith('typeshade '))), source).toEqual(
        sorted([...refusal, sentence].map((line) => `typeshade ${line}`)),
      );
      expect(
        editor.filter((line) => line.startsWith('typescript ') && line.endsWith(`@${written}`)),
        source,
      ).toEqual([]);
    });
  }

  it('is the same sentence wherever the name is written, more than once, at each', () => {
    const source =
      header +
      'export function f(): f32 {\n  const w = [fmod(1., 2.), fmod(3., 2.)];\n  return 1.;\n}\n';
    const sentence = said(names['a callee that truncates']!);
    expect(shownAt(source).filter((line) => line.endsWith('@fmod'))).toEqual([
      `typeshade ${sentence}`,
      `typeshade ${sentence}`,
    ]);
  });

  it('reads a bare type the compiler does read once, in the sentence it gives', () => {
    const source = header + statementIn['a try block']!('const v: float3 = vec3(0.);');
    const twin = header + 'export function f(a: float3): f32 {\n  return 1.;\n}\n';
    const sentence = compiled(twin)[0]!;
    expect(sentence).toContain("HLSL's float3 is vec3 here.");
    expect(shownAt(source).filter((line) => line.endsWith('@float3'))).toEqual([
      `typeshade ${sentence}`,
    ]);
    expect(compiled(source).filter((line) => line.endsWith('@float3'))).toEqual([sentence]);
  });

  it('says nothing of a name the file declares', () => {
    const source =
      header +
      'function lerp(a: f32, b: f32, t: f32): f32 {\n  return a + (b - a) * t;\n}\n' +
      statementIn['a try block']!('const v = lerp(1., 2., 0.5);');
    expect(compiled(source).map((line) => line.split(' ')[0])).toEqual(['TS8013']);
    expect(shownAt(source).map((line) => line.split(' ').slice(0, 2).join(' '))).toEqual([
      'typeshade TS8013',
    ]);
  });

  it("keeps TypeScript's own report of a name the table does not have", () => {
    const source = header + statementIn['a try block']!('const v = colr + clmap(1., 0., 1.);');
    expect(
      shownAt(source)
        .filter((line) => line.startsWith('typescript '))
        .sort(),
    ).toEqual([
      "typescript 2304 Cannot find name 'colr'. @colr",
      "typescript 2552 Cannot find name 'clmap'. Did you mean 'clamp'? @clmap",
    ]);
  });

  it('leaves TypeScript to say a name in a program the compiler accepts', () => {
    const source =
      header + 'type A = groupshared<f32>;\n' + 'export function f(): f32 {\n  return 1.;\n}\n';
    expect(compiled(source)).toEqual([]);
    expect(shownAt(source)).toEqual([
      "typescript 2304 Cannot find name 'groupshared'. @groupshared",
    ]);
  });

  describe('the arguments of a generic the compiler refused at its name', () => {
    const inParameter = (type: string): string =>
      `${header}export function f(a: ${type}): f32 {\n  return 1.;\n}\n`;
    const sentenceOf = (type: string): string => {
      const errors = compiled(inParameter(type));
      expect(errors, type).toHaveLength(1);
      return errors[0]!;
    };

    it('is said for an address space inside another one, and inside an unknown generic', () => {
      for (const [type, outer, inner] of [
        ['groupshared<shared<f32>>', 'groupshared<f32>', 'shared<f32>'],
        ['foo<groupshared<f32>>', 'foo<f32>', 'groupshared<f32>'],
        ['foo<array<groupshared<f32>, 4>>', 'foo<f32>', 'groupshared<f32>'],
        ['foo<f32, groupshared<f32>>', 'foo<f32>', 'groupshared<f32>'],
      ] as const) {
        const source = inParameter(type);
        expect(compiled(source), type).toEqual([sentenceOf(outer)]);
        expect(
          sorted(shownAt(source).filter((line) => line.startsWith('typeshade '))),
          type,
        ).toEqual(
          sorted([sentenceOf(outer), sentenceOf(inner)].map((line) => `typeshade ${line}`)),
        );
        expect(
          shownAt(source).filter((line) => line.startsWith('typescript ')),
          type,
        ).toEqual([]);
      }
    });

    it('leaves TypeScript to say the arguments of a generic nothing refuses', () => {
      const unused = `${header}type A = foo<groupshared<f32>>;\nexport function f(): f32 {\n  return 1.;\n}\n`;
      expect(compiled(unused)).toEqual([]);
      expect(shownAt(unused)).toEqual([
        "typescript 2304 Cannot find name 'foo'. @foo",
        "typescript 2304 Cannot find name 'groupshared'. @groupshared",
      ]);
    });
  });
});
