// Verifies: Rule 12.7, Rule 2.1, Rule 7.10 (docs/language-design.md; traced in reqs/).

import {
  isIdentifier,
  isInterfaceDeclaration,
  isMethodSignatureDeclaration,
} from 'typescript/ast/is';
import type { Declaration } from 'typescript/ast';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { describe, it, expect } from 'bun:test';
import {
  createTypeshadeLanguageServiceWith,
  analyzeSourceFile,
  createTypeshadeLanguageService,
} from './service.js';
import { SHADE_DTS } from './ambient.js';
import { checkDocuments } from './check.js';
import { compile } from '../compiler/ts/compile.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { MATH_CONST_ALIAS, MATH_MEMBER_NAMES } from '../compiler/ts/math-alias.js';
import { compilerRefusal } from './ambient-parity-fixtures.js';

function mathObjectMembers(dts: string): { readonly calls: string[]; readonly values: string[] } {
  const sf = parseSourceFile('shade.d.ts', dts);
  const calls = new Set<string>();
  const values = new Set<string>();
  for (const st of sf.statements) {
    if (!isInterfaceDeclaration(st) || st.name.text !== 'MathObject') continue;
    for (const m of st.members) {
      const name = getNameOfDeclaration(m as Declaration);
      if (name === undefined || !isIdentifier(name)) continue;
      (isMethodSignatureDeclaration(m) ? calls : values).add(name.text);
    }
  }
  return { calls: [...calls].sort(), values: [...values].sort() };
}

const COMPILER_VALUES: readonly string[] = Object.keys(MATH_CONST_ALIAS).sort();

const COMPILER_CALLS: readonly string[] = MATH_MEMBER_NAMES.filter(
  (n) => !COMPILER_VALUES.includes(n),
).sort();

function mathNameDrift(dts: string): string[] {
  const declared = mathObjectMembers(dts);
  const drift: string[] = [];
  for (const [kind, named, has] of [
    ['call', COMPILER_CALLS, declared.calls],
    ['value', COMPILER_VALUES, declared.values],
  ] as const) {
    for (const n of named) {
      if (!has.includes(n)) {
        drift.push(`Math.${n} is a ${kind} the compiler resolves and the library does not declare`);
      }
    }
    for (const n of has) {
      if (!named.includes(n)) {
        drift.push(`Math.${n} is a ${kind} the library declares and the compiler does not resolve`);
      }
    }
  }
  return drift;
}

const ARITIES = [0, 1, 2, 3, 4] as const;

const PARAMETERS = ['x', 'y', 'z', 'w'] as const;

const callSource = (name: string, arity: number): string =>
  '"use typeshade"\nexport function f(x: f32, y: f32, z: f32, w: f32): f32 {\n' +
  `  return Math.${name}(${PARAMETERS.slice(0, arity).join(', ')})\n}\n`;

const valueSource = (name: string): string =>
  `"use typeshade"\nexport function f(): f32 {\n  return Math.${name}\n}\n`;

const unmerged = createTypeshadeLanguageServiceWith({}, analyzeSourceFile, { merge: false });

let opened = 0;

const typescriptRefusal = (source: string): string | null => {
  const uri = `/math/${opened++}.shade.ts`;
  unmerged.openDocument(uri, source);
  const errors = unmerged
    .getDiagnostics(uri)
    .filter((d) => d.source === 'typescript' && d.severity === 'error');
  unmerged.closeDocument(uri);
  const first = errors[0];
  return first === undefined ? null : `TS${String(first.code)}: ${first.message.split('\n')[0]!}`;
};

const disagreements = (
  name: string,
): { arity: number; typescript: string | null; compiler: string | null }[] =>
  ARITIES.flatMap((arity) => {
    const source = callSource(name, arity);
    const typescript = typescriptRefusal(source);
    const compiler = compilerRefusal(source);
    return (typescript === null) === (compiler === null) ? [] : [{ arity, typescript, compiler }];
  });

const KNOWN_DISAGREEMENT: Readonly<Record<string, string>> = { random: '#181' };

describe("the Math object the ambient library declares is the compiler's table (#186)", () => {
  const declared = mathObjectMembers(SHADE_DTS);

  it('reads both sides, so no arm below is vacuous', () => {
    expect(declared.calls.length).toBeGreaterThan(25);
    expect(declared.calls).toContain('sin');
    expect(declared.values).toContain('PI');
    expect(COMPILER_CALLS).toContain('cbrt');
    expect(COMPILER_VALUES).toContain('SQRT1_2');
  });

  it('declares every name the compiler resolves on Math, as the call or the value it is', () => {
    expect(mathNameDrift(SHADE_DTS)).toEqual([]);
  });

  it('sees a name one side lacks, in either direction, in a doctored copy of the library', () => {
    const withoutCall = SHADE_DTS.replace(/^ {2}sin[<(].*\n/m, '');
    expect(withoutCall).not.toBe(SHADE_DTS);
    expect(mathNameDrift(withoutCall)).toEqual([
      'Math.sin is a call the compiler resolves and the library does not declare',
    ]);
    const withoutValue = SHADE_DTS.replace(/^ {2}readonly PI: f32\n/m, '');
    expect(withoutValue).not.toBe(SHADE_DTS);
    expect(mathNameDrift(withoutValue)).toEqual([
      'Math.PI is a value the compiler resolves and the library does not declare',
    ]);
    const withExtra = SHADE_DTS.replace(
      'interface MathObject {\n',
      'interface MathObject {\n  clz32(x: number): number\n',
    );
    expect(withExtra).not.toBe(SHADE_DTS);
    expect(mathNameDrift(withExtra)).toEqual([
      'Math.clz32 is a call the library declares and the compiler does not resolve',
    ]);
  });

  const swept = [...new Set([...COMPILER_CALLS, ...declared.calls])]
    .filter((name) => !(name in KNOWN_DISAGREEMENT))
    .sort();

  it('sweeps every call the two tables name but the recorded exclusion', () => {
    expect(swept.length).toBeGreaterThanOrEqual(COMPILER_CALLS.length - 1);
    expect(swept).toContain('cbrt');
    expect(swept).toContain('atan');
    expect(swept).not.toContain('random');
  });

  for (const name of swept) {
    it(`Math.${name}: at every count of arguments both halves accept it or both refuse it`, () => {
      expect(disagreements(name)).toEqual([]);
    });
  }

  it('Math.random is the one exclusion, and it is still needed (#181)', () => {
    expect(
      disagreements('random').map((d) => d.arity),
      "Math.random's halves agree now, or differ at other counts: delete its KNOWN_DISAGREEMENT entry (#181)",
    ).toEqual([0, 1]);
  });

  for (const name of COMPILER_VALUES) {
    it(`Math.${name}: a value both halves read`, () => {
      const source = valueSource(name);
      expect([typescriptRefusal(source), compilerRefusal(source)]).toEqual([null, null]);
    });
  }

  it.each(Object.entries(MATH_CONST_ALIAS))(
    "Math.%s has the compiler's f32 type and retains literal precision in f64 positions",
    (name, value) => {
      const source = `"use typeshade";
const { ${name}: pattern } = Math;
const member = Math.${name};
const DIRECT: f64 = 2 * Math.${name};
const PATTERN: f64 = pattern;
const MEMBER = f64(member);
const CAST = f64(Math.${name});
const NARROW = f64(f32(Math.${name}));
export function read(): f64 { return Math.${name}; }
`;
      const result = compile(source);
      expect(result.diagnostics).toEqual([]);
      const service = createTypeshadeLanguageService();
      service.openDocument('constant.shade.ts', source);
      expect(service.getDiagnostics('constant.shade.ts')).toEqual([]);
      const offset = source.indexOf(`Math.${name}`);
      expect(
        service.getHover('constant.shade.ts', service.positionAt('constant.shade.ts', offset + 5))
          ?.contents,
      ).toContain(`(property) Math.${name}: f32`);
      for (const [alias, type] of [
        ['pattern', 'f32'],
        ['member', 'f64'],
      ] as const) {
        const at = source.lastIndexOf(alias);
        expect(
          service.getHover('constant.shade.ts', service.positionAt('constant.shade.ts', at))
            ?.contents,
        ).toContain(`${alias}: ${type}`);
      }
      expect(compileTsSource(source).expressions.find((e) => e.start === offset)?.type).toEqual({
        kind: 'scalar',
        scalar: 'f32',
      });
      const constants = new Map(result.module.consts.map((c) => [c.name, c.cpuValue]));
      expect(constants.get('DIRECT')).toBe(2 * value);
      for (const id of ['PATTERN', 'MEMBER', 'CAST']) expect(constants.get(id)).toBe(value);
      expect(constants.get('NARROW')).toBe(Math.fround(value));
      expect(result.eval('read')).toBe(value);
    },
  );
});

describe('a Math member the compiler expands, and atan(y, x), is written one way in both halves (#186)', () => {
  const programOf = (expression: string): string =>
    `"use typeshade"\nexport function f(x: f32, y: f32, z: f32): f32 {\n  return ${expression}\n}\n`;
  const errorsOf = (source: string): string[] =>
    compile(source)
      .diagnostics.filter((d) => d.category === 'error')
      .map((d) => `${d.code} ${d.message}`);

  const EXPRESSIONS: readonly (readonly [string, string, string, string])[] = [
    ['Math.log10(x)', 'log10', 'log10(x: f32): f32', 'base-10 logarithm'],
    ['Math.log1p(x)', 'log1p', 'log1p(x: f32): f32', 'natural logarithm of (1 plus'],
    ['Math.expm1(x)', 'expm1', 'expm1(x: f32): f32', 'minus 1'],
    ['Math.cbrt(x)', 'cbrt', 'cbrt(x: f32): f32', 'cube root'],
    ['Math.hypot(x, y)', 'hypot', 'hypot(a: f32, b: f32, c?: f32): f32', 'Euclidean length'],
    ['Math.hypot(x, y, z)', 'hypot', 'hypot(a: f32, b: f32, c: f32): f32', 'Euclidean length'],
    ['Math.hypot(3, 4)', 'hypot', 'hypot(a: f32, b: f32, c?: f32): f32', 'Euclidean length'],
    ['Math.atan(y, x)', 'atan', 'atan(y: f32, x: f32): f32', 'using the signs of both arguments'],
    ['Math.atan(x)', 'atan', 'atan(x: f32): f32', 'arctangent of `x`'],
  ];

  for (const [expression, member, signature, phrase] of EXPRESSIONS) {
    it(`${expression}: compiled, nothing in the editor, and ${member} hovers as ${signature}`, () => {
      const source = programOf(expression);
      expect(errorsOf(source)).toEqual([]);
      expect(compile(source).wgsl).toBeDefined();
      const editor = createTypeshadeLanguageService();
      const uri = '/math/expanded.shade.ts';
      editor.openDocument(uri, source);
      expect(editor.getDiagnostics(uri)).toEqual([]);
      expect(typescriptRefusal(source)).toBeNull();
      expect(
        checkDocuments([{ path: 'expanded.shade.ts', uri, text: source }]).diagnostics.filter(
          (d) => d.severity === 'error',
        ),
      ).toEqual([]);
      const at = editor.positionAt(uri, source.indexOf(`Math.${member}`) + 'Math.'.length + 1);
      const hover = editor.getHover(uri, at)?.contents ?? '';
      expect(hover.split('\n')[1]).toBe(`(method) Math.${signature}`);
      expect(hover).toContain(phrase);
    });
  }

  const WRONG_COUNT: readonly (readonly [string, string])[] = [
    ['Math.log10()', 'TS8003 log10 expects 1 argument.'],
    ['Math.log1p(x, y)', 'TS8003 log1p expects 1 argument.'],
    ['Math.expm1(x, y)', 'TS8003 expm1 expects 1 argument.'],
    ['Math.cbrt(x, y)', 'TS8003 cbrt expects 1 argument.'],
    ['Math.hypot(x)', 'TS8003 hypot expects 2 or 3 arguments.'],
    ['Math.hypot(x, y, z, x)', 'TS8003 hypot expects 2 or 3 arguments.'],
    ['Math.atan()', 'TS8019 Math.atan expects 1 argument, or 2 for atan(y, x), got 0.'],
    ['Math.atan(x, y, z)', 'TS8019 Math.atan expects 1 argument, or 2 for atan(y, x), got 3.'],
  ];

  for (const [expression, sentence] of WRONG_COUNT) {
    it(`${expression}: one sentence, ${sentence}`, () => {
      const source = programOf(expression);
      expect(errorsOf(source)).toEqual([sentence]);
      const editor = createTypeshadeLanguageService();
      const uri = '/math/refused.shade.ts';
      editor.openDocument(uri, source);
      expect(
        editor.getDiagnostics(uri).map((d) => `${d.source} ${String(d.code)} ${d.message}`),
      ).toEqual([`typeshade ${sentence}`]);
    });
  }
});

describe("a builtin's scalar overload returns ScalarOf, and the type it gives is the compiler's (change 0063)", () => {
  const programOf = (ret: string, expression: string): string =>
    `"use typeshade"\nexport function f(a: f32, b: f32, i: i32, u: u32, d: f64, c: bool): ${ret} {\n  return ${expression}\n}\n`;
  const errorsOf = (source: string): string[] =>
    compile(source)
      .diagnostics.filter((x) => x.category === 'error')
      .map((x) => `${x.code} ${x.message}`);

  const CALLS: readonly (readonly [string, string, string, string])[] = [
    ['atan2(a, b)', 'f32', 'f32', 'u32'],
    ['atan2(f32(2.), 3.)', 'f32', 'f32', ''],
    ['atan2(2., a)', 'f32', 'f32', 'i32'],
    ['clamp(i, 0, 10)', 'i32', 'i32', 'f32'],
    ['clamp(0.5, 0., a)', 'f32', 'f32', 'u32'],
    ['min(u, u)', 'u32', 'u32', 'i32'],
    ['max(d, 1.)', 'f64', 'f64', 'f32'],
    ['abs(i)', 'i32', 'i32', 'f32'],
    ['select(a, b, c)', 'f32', 'f32', 'i32'],
    ['fma(1., 2., a)', 'f32', 'f32', 'u32'],
  ];

  it('atan2(2., 3.): the compiler writes the value and the editor takes the same program', () => {
    const source = programOf('f32', 'atan2(2., 3.)');
    expect(errorsOf(source)).toEqual([]);
    expect(compile(source).wgsl).toContain('return 0.5880026035475675;');
    const editor = createTypeshadeLanguageService();
    const uri = '/scalar-of/written.shade.ts';
    editor.openDocument(uri, source);
    expect(editor.getDiagnostics(uri)).toEqual([]);
    const at = editor.positionAt(uri, source.indexOf('return atan2') + 8);
    expect(editor.getHover(uri, at)?.contents).toContain('f32');
  });

  for (const [expression, compiled, hovered, other] of CALLS) {
    it(`${expression}: ${compiled} to the compiler, ${hovered} in the editor's hover`, () => {
      const source = programOf(compiled, expression);
      expect(errorsOf(source)).toEqual([]);
      expect(compile(source).wgsl).toContain(expression.slice(0, expression.indexOf('(')));
      if (other !== '')
        expect(errorsOf(programOf(other, expression))).toEqual([
          `TS8003 Function "f" return type mismatch: declared ${other}, got ${compiled}.`,
        ]);
      const editor = createTypeshadeLanguageService();
      const uri = '/scalar-of/call.shade.ts';
      editor.openDocument(uri, source);
      expect(editor.getDiagnostics(uri)).toEqual([]);
      const name = expression.slice(0, expression.indexOf('('));
      const hover =
        editor.getHover(uri, editor.positionAt(uri, source.indexOf(`return ${name}`) + 8))
          ?.contents ?? '';
      expect(new RegExp(`^function ${name}\\([^\\n]*\\): (\\w+)$`, 'm').exec(hover)?.[1]).toBe(
        hovered,
      );
      expect(hover).not.toContain('ScalarOf');
    });
  }

  it('ScalarOf written where a shader type is due is refused in both halves, as VecFor2 is', () => {
    for (const type of ['ScalarOf<f32>', 'VecFor2<f32>']) {
      const source = `"use typeshade"\nexport function f(a: f32): f32 {\n  const x: ${type} = a\n  return a\n}\n`;
      const sentence = `TS8002 Type arguments are not supported yet (got "${type.slice(0, type.indexOf('<'))}<...>").`;
      expect(errorsOf(source)).toEqual([sentence]);
      const editor = createTypeshadeLanguageService();
      const uri = '/scalar-of/refused.shade.ts';
      editor.openDocument(uri, source);
      expect(
        editor
          .getDiagnostics(uri)
          .filter((d) => d.source === 'typeshade')
          .map((d) => `${String(d.code)} ${d.message}`),
      ).toEqual([sentence]);
    }
  });
});
