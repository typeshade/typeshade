// Verifies: Rule 12.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 12.7, Rule 2.1 (docs/language-design.md; traced in reqs/).

import { analyzedTreeOf } from '../compiler/ts/source-file/analyzed-tree.js';
import { describe, it, expect } from 'vitest';
import { mergeDiagnostics } from './diagnostics.js';
import { compile } from '../compiler/ts/compile.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import type { TypeshadeDiagnostic } from './types.js';
import {
  URI,
  diagnosticsOf,
  typeScriptHalfOf,
  typeScriptDiagnosticsOf,
} from './diagnostics-fixtures.js';

describe('Bun names share the compiler refusal across both halves', () => {
  const source = (body: string): string =>
    `"use typeshade"; export function run(): f32 { ${body} }`;
  it.each([
    ['value', 'return Bun;', 'TS8022', 'Unknown identifier "Bun".'],
    ['member', 'return Bun.version;', 'TS8022', 'Unknown identifier "Bun".'],
    [
      'call',
      'return Bun();',
      'TS8004',
      'Unknown function "Bun". Declare it in this file, or import it from another shader module.',
    ],
    [
      'type',
      'const x: Bun = 1.; return 1.;',
      'TS8002',
      'Unknown type "Bun". Declare it in this file, or import it from another shader module.',
    ],
  ])('%s keeps one compiler sentence at the authored name', (_name, body, code, message) => {
    const text = source(body!);
    const expected = { code, message, start: text.indexOf('Bun'), length: 3 };
    expect(
      compile(text).diagnostics.map(({ code, message, start, length }) => ({
        code,
        message,
        start,
        length,
      })),
    ).toEqual([expected]);
    expect(
      diagnosticsOf(text).map(({ code, message, span }) => ({ code, message, ...span })),
    ).toEqual([expected]);
    expect(typeScriptHalfOf(text).map((d) => d.code)).toEqual([2868]);
  });

  it('keeps a separate unknown name', () => {
    const text = source('return Bun + missing;');
    const expected = [
      ['TS8022', 'Unknown identifier "Bun".'],
      ['TS8022', 'Unknown identifier "missing".'],
    ];
    expect(compile(text).diagnostics.map((d) => [d.code, d.message])).toEqual(expected);
    expect(diagnosticsOf(text).map((d) => [d.code, d.message])).toEqual(expected);
  });

  it('accepts an authored local called Bun in both halves', () => {
    const text = source('const Bun: f32 = 2.; return Bun;');
    const compiled = compile(text);
    expect(compiled.diagnostics).toEqual([]);
    expect(diagnosticsOf(text)).toEqual([]);
    expect(compiled.eval('run', [])).toBe(2);
  });

  it.each([
    'new Bun()',
    'new Bun.member()',
    'new (Bun)()',
    'new Unknown<Bun>()',
    'new Unknown(Bun)',
    'new Unknown<Bun>(Bun)',
    'new Bun(Bun)',
    'new Bun.member(Bun)',
  ])('%s merges the target and keeps independent argument errors', (expression) => {
    const text = source(`const x = ${expression}; return 1.;`);
    const name = expression.includes('Unknown') ? 'Unknown' : 'Bun';
    const expected = [
      {
        code: 'TS8022',
        message: `Unknown identifier "${name}".`,
        start: text.indexOf(expression),
        length: expression.length,
      },
    ];
    if (expression.includes('<Bun>'))
      expected.push({
        code: 'TS8002',
        message:
          'Unknown type "Bun". Declare it in this file, or import it from another shader module.',
        start: text.indexOf('<Bun>') + 1,
        length: 3,
      });
    expect(
      compile(text).diagnostics.map(({ code, message, start, length }) => ({
        code,
        message,
        start,
        length,
      })),
    ).toEqual(expected);
    const editor = diagnosticsOf(text);
    expect(
      editor
        .filter((d) => d.source === 'typeshade')
        .map(({ code, message, span }) => ({ code, message, ...span })),
    ).toEqual(expected);
    const retained = editor.filter((d) => d.source === 'typescript');
    const argument = expression.endsWith('(Bun)');
    const unmerged = typeScriptHalfOf(text);
    expect(retained).toEqual(
      argument ? unmerged.filter((d) => d.span.start === text.lastIndexOf('Bun')) : [],
    );
    if (argument)
      expect(retained).toMatchObject([
        { code: 2868, span: { start: text.lastIndexOf('Bun'), length: 3 } },
      ]);
  });

  for (const code of [2867, 2868]) {
    const text = source('return Bun;');
    const analysis = compileTsSource(text, { emit: false });
    const start = text.indexOf('Bun');
    const diagnostic: TypeshadeDiagnostic = {
      uri: URI,
      source: 'typescript',
      code,
      severity: 'error',
      message: 'Bun needs host typings.',
      span: { start, length: 3 },
      range: { start: { line: 0, character: start }, end: { line: 0, character: start + 3 } },
    };
    const compiler: TypeshadeDiagnostic = {
      ...diagnostic,
      source: 'typeshade',
      code: 'TS8022',
      message: 'Unknown identifier "Bun".',
    };
    const merged = (t = diagnostic, c = compiler) =>
      mergeDiagnostics(analyzedTreeOf(analysis), [t], [c], analysis, undefined);
    it(`merges TS${code} only at the same name`, () => {
      expect(merged()).toEqual([compiler]);
    });
    it.each([
      ['different start', { span: { start: start - 1, length: 4 } }],
      ['longer span', { span: { start, length: 4 } }],
      ['other document', { uri: 'other.ts' }],
      ['warning', { severity: 'warning' as const }],
      ['other refusal', { code: 'TS8003' }],
    ] as const)(`keeps TS${code} beside a %s`, (_name, patch) => {
      expect(merged(diagnostic, { ...compiler, ...patch })).toHaveLength(2);
    });
    it(`keeps TS${code} without a compiler refusal`, () => {
      expect(mergeDiagnostics(analyzedTreeOf(analysis), [diagnostic], [], analysis, undefined)).toEqual([
        diagnostic,
      ]);
    });
    it(`keeps a TS${code} warning`, () => {
      expect(merged({ ...diagnostic, severity: 'warning' })).toHaveLength(2);
    });
  }
});

describe('a program that is genuinely wrong still reports', () => {
  it('v * "x" keeps the TypeScript diagnostic about the string operand', () => {
    const source = '"use typeshade"\nexport function f(v: vec3): vec3 {\n  return v * "x"\n}\n';
    expect(typeScriptHalfOf(source).some((d) => d.code === 2363)).toBe(true);
  });

  it('1 * "x", with no vector anywhere, is untouched', () => {
    const source = '"use typeshade"\nexport function f(): f32 {\n  return 1 * "x"\n}\n';
    expect(typeScriptHalfOf(source).some((d) => d.code === 2363)).toBe(true);
  });

  it('a vector assigned into a scalar keeps TS2322', () => {
    const source =
      '"use typeshade"\nexport function f(v: vec3): f32 {\n  let n: f32 = v\n  return n\n}\n';
    expect(typeScriptHalfOf(source).some((d) => d.code === 2322)).toBe(true);
  });
});

describe('the compiler front end stays the authority on what combines with what', () => {
  it('vec3(1.) + vec2(1.) is reported once, by the compiler', () => {
    const source =
      '"use typeshade"\nexport function f(): vec3 {\n  return vec3(1.) + vec2(1.)\n}\n';
    const diagnostics = diagnosticsOf(source);
    expect(typeScriptDiagnosticsOf(source), 'TypeScript would say this twice over').toEqual([]);
    expect(
      diagnostics.map((d) => `${d.source} ${d.code}`),
      'the editor should show exactly the compiler TYPE_MISMATCH',
    ).toEqual(['typeshade TS8003']);
  });
});

describe("the editor shows the compiler's one diagnostic, at its span (both halves)", () => {
  const cases: Readonly<Record<string, readonly [string, string]>> = {
    'a value from an unknown function, through an operation': [
      '"use typeshade"\nexport function f(x: f32, v: vec3): vec4 {\n  const c = lerp(v, vec3(1.), 0.5)\n  return vec4(c * x, 1.)\n}\n',
      'TS8004 Unknown function "lerp". HLSL\'s lerp is mix here. @lerp',
    ],
    'a value from an unknown field, into a declared local': [
      '"use typeshade"\nclass Frame {\n  time: f32\n}\ndeclare const frame: uniform<Frame>\nexport function f(): vec3 {\n  const t = frame.tiem * 2.\n  const u: vec3 = t\n  return u\n}\n',
      'TS8022 Unknown field "tiem" on Frame. Did you mean "time"? @tiem',
    ],
    'a value from a call one argument short': [
      '"use typeshade"\nexport function f(x: f32): vec4 {\n  const c = clamp(x, 0.)\n  return vec4(c * 2., 1.)\n}\n',
      'TS8019 clamp expects 3 argument(s), got 2. @clamp(x, 0.)',
    ],
    'a scalar returned for a vector': [
      '"use typeshade"\nexport function f(v: vec3): vec3 {\n  return length(v)\n}\n',
      'TS8003 Function "f" return type mismatch: declared vec3, got f32. @return length(v)',
    ],
    'the second of two returns': [
      '"use typeshade"\nexport function f(x: f32, v: vec3): vec3 {\n  if (x > 0.) {\n    return v\n  }\n  return x\n}\n',
      'TS8003 Function "f" return type mismatch: declared vec3, got f32. @return x',
    ],
    'a vector returned for an entry output struct': [
      '"use typeshade"\ninterface C {\n  color: location<0, vec4>;\n}\n@fragment export function fs(): C {\n  return vec4(1.)\n}\n',
      'TS8003 Function "fs" return type mismatch: declared C, got vec4. @return vec4(1.)',
    ],
  };
  const at = (source: string, start: number, length: number): string =>
    source.slice(start, start + length);
  for (const [name, [source, only]] of Object.entries(cases)) {
    it(name, () => {
      const compiler = compileTsSource(source)
        .diagnostics.filter((d) => d.category === 'error')
        .map((d) => `${String(d.code)} ${d.message} @${at(source, d.start, d.length)}`);
      const editor = diagnosticsOf(source).map(
        (d) => `${String(d.code)} ${d.message} @${at(source, d.span.start, d.span.length)}`,
      );
      expect(compiler, source).toEqual([only]);
      expect(editor, source).toEqual([only]);
    });
  }
});

describe('a field that holds a function draws no TypeScript diagnostic (Rule 8.16)', () => {
  const cases: Readonly<Record<string, string>> = {
    'an expression body': `class A { k: f32 = 1.; f = (p: f32): f32 => p * this.k }`,
    'a block body with a local': `class A { k: f32 = 1.; f = (p: f32): f32 => { const d = p * this.k; return d } }`,
    'a function expression': `class A { k: f32 = 1.; f = function (this: A, p: f32): f32 { const d = p * this.k; return d } }`,
  };
  for (const [what, cls] of Object.entries(cases)) {
    it(what, () => {
      const source = `"use typeshade"\n${cls}\nexport function g(a: A): f32 { return a.f(2.) }\n`;
      expect(diagnosticsOf(source).map((d) => `${d.source} ${d.code}: ${d.message}`)).toEqual([]);
    });
  }
});

describe("the _ of a phony assignment is the compiler's to judge (Rule 12.7)", () => {
  const said = (body: string): string[] =>
    diagnosticsOf(`"use typeshade"\n${body}\n`).map((d) => `${d.source} ${d.code}: ${d.message}`);

  it('_ = max(a, 1.) is clean, as it compiles', () => {
    expect(said('export function f(a: f32): f32 { _ = max(a, 1.); return a; }')).toEqual([]);
  });

  it('the phony statement inside a block, a loop and an arrow that returns nothing is clean', () => {
    expect(
      said(
        [
          'function g(x: f32): f32 { return x * 2.; }',
          'export function f(a: f32): f32 {',
          '  if (a > 0.) { _ = sqrt(a); }',
          '  for (let i = 0; i < 3; i++) { _ = g(a); }',
          '  const h = (x: f32) => _ = max(x, 1.);',
          '  h(a);',
          '  return a;',
          '}',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it("_ = a + 1. keeps the compiler's one refusal and no TS2304", () => {
    expect(said('export function f(a: f32): f32 { _ = a + 1.; return a; }')).toEqual([
      'typeshade TS8099: "_ = ..." drops the result of a call. "a + 1." is not one, so there is nothing to drop; remove the line.',
    ]);
  });

  it('a `_` read as a value, or written by any other operator, keeps TS2304', () => {
    const read = 'export function f(a: f32): f32 { const y = _; return a; }';
    const added = 'export function f(a: f32): f32 { _ += 1.; return a; }';
    for (const body of [read, added]) {
      expect(typeScriptDiagnosticsOf(`"use typeshade"\n${body}\n`)).toEqual([
        "TS2304: Cannot find name '_'.",
      ]);
    }
    expect(said(read)).toEqual(['typeshade TS8022: Unknown identifier "_".']);
    expect(said(added)).toEqual(['typeshade TS8022: Cannot assign to unknown name "_".']);
  });
});
