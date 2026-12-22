// Verifies: Rule 3.1 (docs/language-design.md; traced in reqs/).

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ScriptKind } from 'typescript/ast';
import { afterEach, describe, expect, it } from 'bun:test';
import type { TextSpan } from '../../core/text-span.js';
import { browserLikeHost } from '../../testing/browser-like-host.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { checkDocuments } from '../../language-service/check.js';
import { compile } from './compile.js';
import {
  findUseTypeshadeDirective,
  hasUseTypeshadeDirective,
  isUseTypeshadeDirective,
} from './directive.js';
import { directiveSpans } from './directive-scan.js';
import { isDirectiveStatement } from './directive-statement.js';
import { replaceCompilerHost } from './program/compiler-host.js';
import { ISOLATED_OPTIONS, withInMemoryProject } from './program/in-memory-program.js';
import { resetCompilerTransport } from './program/init-compiler.js';
import { parseSourceFile } from './program/source-file.js';
import { isTypeshadeSource } from './source-file.js';

const ROOT = new URL('../../../', import.meta.url).pathname;
const BOM = '\uFEFF';
const BODY = 'export function f(x: f32): f32 {\n  return x * 2.;\n}\n';

function parsedSpans(text: string): TextSpan[] {
  const mark = text.startsWith(BOM) ? 1 : 0;
  const sourceFile = parseSourceFile('directive.ts', text.slice(mark), ScriptKind.TS);
  return sourceFile.statements.filter(isDirectiveStatement).map((statement) => {
    const start = statement.getStart(sourceFile);
    return { start: start + mark, length: statement.getEnd() - start };
  });
}

function scannedSpans(text: string): TextSpan[] {
  const mark = text.startsWith(BOM) ? 1 : 0;
  return directiveSpans(text.slice(mark)).map((s) => ({ start: s.start + mark, length: s.length }));
}

function shaderFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules') return [];
    if (statSync(path).isDirectory()) return shaderFiles(path);
    return name.endsWith('.shade.ts') ? [path] : [];
  });
}

const EDGES: readonly (readonly [string, string])[] = [
  ['the directive first', `"use typeshade";\n${BODY}`],
  ['single quotes', `'use typeshade';\n${BODY}`],
  ['no semicolon', `"use typeshade"\n${BODY}`],
  ['a line comment before', `// header\n"use typeshade";\n${BODY}`],
  ['a block comment before', `/* SPDX */\n/** doc */\n"use typeshade";\n${BODY}`],
  ['a shebang', `#!/usr/bin/env node\n"use typeshade";\n${BODY}`],
  ['a byte order mark', `${BOM}"use typeshade";\n${BODY}`],
  ['only a byte order mark', BOM],
  ['an empty file', ''],
  ['CRLF line ends', `"use typeshade";\r\n${BODY.replace(/\n/g, '\r\n')}`],
  ['"use strict" before', `"use strict";\n"use typeshade";\n${BODY}`],
  ['"enable f16" after', `"use typeshade";\n"enable f16";\n${BODY}`],
  ['after a class', `class A {\n  x: f32;\n}\n"use typeshade";\n${BODY}`],
  ['after a function', `function g(): f32 {\n  return 1.;\n}\n"use typeshade";\n${BODY}`],
  ['after a const', `const K = 1.;\n"use typeshade";\n${BODY}`],
  ['after a const with no semicolon', `const K = 1.\n"use typeshade";\n${BODY}`],
  ['an escape in the string', `"use\\x20typeshade";\n${BODY}`],
  ['a template string', `\`use typeshade\`;\n${BODY}`],
  ['a concatenation', `"use " + "typeshade";\n${BODY}`],
  ['a member read of the string', `"use typeshade".length;\n${BODY}`],
  ['a call of the string on the next line', `"use typeshade"\n(f)(1);\n${BODY}`],
  ['inside a function', `function g() {\n  "use typeshade";\n}\n${BODY}`],
  ['inside a block', `{\n  "use typeshade";\n}\n${BODY}`],
  ['the body of an if', `if (true) "use typeshade";\n${BODY}`],
  ['the body of an else', `if (false) {} else "use typeshade";\n${BODY}`],
  ['a label', `here: "use typeshade";\n${BODY}`],
  ['an assignment', `let s = "use typeshade";\n${BODY}`],
  ['an import of the name', `import "use typeshade";\n${BODY}`],
  ['a type alias', `type T = "use typeshade";\n${BODY}`],
  ['twice', `"use typeshade";\n"use typeshade";\n${BODY}`],
  ['after a regular expression', `const r = /"/;\n"use typeshade";\n${BODY}`],
  ['after a template with a substitution', `const t = \`a\${"}"}b\`;\n"use typeshade";\n${BODY}`],
  ['a comment at the end of the line', `"use typeshade"; // the directive\n${BODY}`],
  ['a comment between the string and the semicolon', `"use typeshade" /* c */;\n${BODY}`],
  ['an arrow body', `const g = () => "use typeshade";\n${BODY}`],
  ['other words', `"use typeshade!";\n${BODY}`],
  ['after an expression with no semicolon on its line', `foo "use typeshade";\n${BODY}`],
  ['after an object literal on its line', `x = {} "use typeshade";\n${BODY}`],
  ['a postfix increment before on its own line', `i++\n"use typeshade";\n${BODY}`],
  ['a non-null read after on its own line', `"use typeshade"\n!x;\n${BODY}`],
  ['after an as const', `x = y as const\n"use typeshade";\n${BODY}`],
  ['after a non-null read', `let t = a!\n"use typeshade";\n${BODY}`],
  ['after an instantiation expression', `f<string>\n"use typeshade";\n${BODY}`],
  ['after an assigned instantiation expression', `x = a<b>\n"use typeshade";\n${BODY}`],
  ['after a do-while on its line', `do x(); while (y) "use typeshade";\n${BODY}`],
  ['after a throw with no operand on its line', `throw\n"use typeshade";\n${BODY}`],
  ['after a yield with no operand on its line', `yield\n"use typeshade";\n${BODY}`],
  ['after a return with no operand on its line', `return\n"use typeshade";\n${BODY}`],
  ['after an await in a script', `await\n"use typeshade";\n`],
  ['after an await in a module', `await\n"use typeshade";\n${BODY}`],
  ['the operand of a prefix increment', `let x = y\n++"use typeshade";\n${BODY}`],
  ['after a keyword as a property name', `x.if\n"use typeshade";\n${BODY}`],
  ['after a failed type argument list', `a < b && c >\n"use typeshade";\n${BODY}`],
  ['after a union type argument list', `a < b | c >\n"use typeshade";\n${BODY}`],
  ['after a type annotation with type arguments', `let u: Map<K, V<W>>\n"use typeshade";\n${BODY}`],
  ['the operand of a yield on its line', `yield "use typeshade";\n${BODY}`],
  ['the operand of a throw on its line', `throw "use typeshade";\n${BODY}`],
  ['the module of an import', `import x from\n"use typeshade";\n${BODY}`],
  ['after a word that names a type operator', `keyof\n"use typeshade";\n${BODY}`],
];

const FRAGMENTS: readonly string[] = [
  'x',
  'x = y',
  'x = y as const',
  'x = y satisfies T',
  'let t = a!',
  'a!',
  'f<string>',
  'x = a<b>',
  'a < b',
  'a < b | c >',
  'a < b && c >',
  'a<b<c>>',
  'f<T>(x)',
  'f<T>',
  'f<T>()',
  'new A<T>()',
  'new A<T>',
  'x = a<b>(c)',
  'x = a<b, c>',
  'x = a<b>c',
  'a <b>c',
  'a?.b<T>',
  'x as T',
  'x as T<U>',
  'a as unknown as T',
  'a satisfies T as U',
  'x as void',
  'x as',
  'x\nas',
  'do x(); while (y)',
  'do x()\nwhile (y)',
  'do { } while (y)',
  'do while (a) b(); while (c)',
  'if (a) do x(); while (b)',
  'do do x(); while (a); while (b)',
  '{ do x(); while (a) }',
  'while (y)',
  'if (a)',
  'if (a) x',
  'if (a) {}',
  'if (a) x(); else',
  'for (;;)',
  'for (const k of ks)',
  'for await (const k of ks)',
  'with (o)',
  'throw',
  'throw e',
  'return',
  'return x',
  'yield',
  'yield x',
  'await',
  'await x',
  'i++',
  'i--',
  '++i',
  'let x = y\n++',
  'x\n--',
  'type',
  'type T = A',
  'type T = A<B>',
  'type F = (a: T) => U',
  'type K = keyof T',
  'type M<T> = T extends infer U ? U : never',
  'type U = A | B',
  'let x: Array<T>',
  'declare const u: uniform<S>',
  'const u: Map<K, V<W>>',
  'let v = <T>x',
  'module',
  'namespace',
  'declare',
  'async',
  'abstract',
  'interface',
  'let',
  'static',
  'get',
  'of',
  'from',
  'is',
  'infer',
  'readonly',
  'keyof',
  'x.if',
  'x.do',
  'x.while',
  'x?.for',
  'x.return',
  'x.throw',
  'x.yield',
  'x.await',
  'x.as',
  'x.from',
  'x.keyof',
  'import x from',
  'import',
  'export',
  'export default',
  'export {}',
  'export default x',
  'export function f() {}',
  'export * from "m"',
  'export * as n from "m"',
  'export = x',
  'export const enum C { A }',
  'import {} from "m"',
  'import type { T } from "m"',
  'import * as n from "m"',
  'import x = require("m")',
  'import.meta',
  'import("m")',
  '/re"/',
  'x / y',
  'x = /"/',
  'const r = a / b / c',
  'let x = y\n/re"/.test(z)',
  'if (a) /"/.test(b)',
  '`a${"}"}b`',
  'const t = `a${ {a: "}"} }b`',
  'function g() {}',
  'function* g() { yield\n"x" }',
  'async function h() { await\n"x" }',
  'class A {}',
  'class A { x: f32; }',
  'abstract class B {}',
  'interface I { a: T }',
  'enum E {}',
  'enum E { A, B }',
  'namespace N {}',
  'declare global {}',
  'declare module "m" {}',
  'const g = () => {}',
  'const g = (a: T) => a',
  'const o = { a: 1, b }',
  'x = {}',
  'x = [1, 2]',
  'label:',
  'new',
  'typeof',
  'void',
  'delete',
  'x in',
  'case',
  'else',
  'debugger',
  'break',
  'continue',
  'this',
  'super',
  'null',
  'true',
  '1',
  '1n',
  '"s"',
  'x!',
  '!x',
  'a!.b',
  'a![0]',
  'a = b!',
  'f()',
  'f(a, b)',
  '(x)',
  '[x]',
  'a ? b : c',
  'x = a ? b : c',
  'x = a\n? b : c',
  'a ?',
  'a =>',
  'x ||',
  'x =',
  'a, b',
  'x\n.y',
  'x\n[0]',
  'x\n(y)',
  'x = typeof y',
  'x = void 0',
  '/* c */',
  '// c\n',
];
const SEPARATORS: readonly string[] = [' ', '\n', ';\n', ';'];
const AFTER: readonly string[] = [
  ';',
  '',
  '\n(x)',
  ' + 1',
  '\n!x',
  ' !x',
  '.length',
  ' as T',
  '\nas T',
  '\n++x',
  '++',
  ' "s"',
];
const DIRECTIVE = '"use typeshade"';

function variants(): string[] {
  const out: string[] = [];
  for (const fragment of FRAGMENTS) {
    for (const separator of SEPARATORS) {
      for (const after of AFTER) out.push(`${fragment}${separator}${DIRECTIVE}${after}\n${BODY}`);
    }
  }
  let seed = 12345;
  const pick = <T>(list: readonly T[]): T => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return list[seed % list.length]!;
  };
  for (let i = 0; i < 20000; i++) {
    let text = '';
    const count = 1 + (i % 3);
    for (let j = 0; j < count; j++) text += pick(FRAGMENTS) + pick(SEPARATORS);
    text += DIRECTIVE + pick(AFTER);
    if (i % 2 === 0) text += `\n${pick(FRAGMENTS)}`;
    out.push(text);
  }
  return out;
}

function withoutSyntaxErrors(texts: readonly string[]): string[] {
  const files = texts.map((text, i) => ({ fileName: `/v${i}.ts`, text }));
  const broken = withInMemoryProject(
    files,
    ISOLATED_OPTIONS,
    (project) => new Set(project.program.getSyntacticDiagnostics().map((d) => String(d.fileName))),
  );
  return texts.filter((_, i) => !broken.has(`/v${i}.ts`));
}

describe('the directive read by the scanner', () => {
  it.each(EDGES)('agrees with the parse on %s', (_what, text) => {
    expect(scannedSpans(text)).toEqual(parsedSpans(text));
  });

  it('agrees with the parse on every generated variant that has no syntax error', () => {
    const valid = withoutSyntaxErrors(variants());
    expect(valid.length).toBeGreaterThan(5000);
    const differ = valid.filter(
      (text) => JSON.stringify(scannedSpans(text)) !== JSON.stringify(parsedSpans(text)),
    );
    expect(differ).toEqual([]);
  });

  it('agrees with the parse on every shader file of examples/, journeys/ and src/', () => {
    const files = ['examples', 'journeys', 'src'].flatMap((dir) => shaderFiles(join(ROOT, dir)));
    expect(files.length).toBeGreaterThan(100);
    const differ = files.filter((file) => {
      const text = readFileSync(file, 'utf8');
      return JSON.stringify(scannedSpans(text)) !== JSON.stringify(parsedSpans(text));
    });
    expect(differ).toEqual([]);
  });

  it('gives the span of the first directive, with the byte order mark counted', () => {
    const text = `${BOM}// c\n"use typeshade";\n${BODY}`;
    const span = findUseTypeshadeDirective(text);
    expect(span).toEqual({ start: 6, length: 16 });
    expect(isUseTypeshadeDirective(text, span!)).toBe(true);
    expect(isUseTypeshadeDirective(text, { start: 6, length: 15 })).toBe(false);
    expect(hasUseTypeshadeDirective(`${BODY}`)).toBe(false);
  });
});

describe('an imported file whose directive the scanner once misread', () => {
  const MAIN = {
    path: 'main.shade.ts',
    uri: '/p/main.shade.ts',
    text:
      '"use typeshade";\nimport { f } from "./lib.shade.js";\n' +
      'export function g(x: f32): f32 { return f(x) }\n',
  };
  const afterStatement =
    '"use typeshade" must be the file\'s first statement: here it follows a variable declaration, ' +
    'so TypeScript reads it as an ordinary string and not as a directive. Move it to the top of the file.';

  it.each([
    ['an as const', 'const K = 1. as const\n', ['lib.shade.ts']],
    ['a non-null read', 'const K = 1.\nconst T = K!\n', ['lib.shade.ts']],
    ['a do-while on its line', 'do {} while (false) ', ['lib.shade.ts']],
    ['a prefix increment of the string', 'let x = 1.\n++', []],
  ])('after %s is linked or skipped alike by compile() and the editor', (_what, before, linked) => {
    const lib = {
      path: 'lib.shade.ts',
      uri: '/p/lib.shade.ts',
      text: `${before}"use typeshade";\n${BODY}`,
    };
    const readDocument = (uri: string): string | undefined =>
      [MAIN, lib].find((d) => d.uri === uri)?.text;
    const compiled = compile(MAIN.text, { fileName: MAIN.uri, readDocument });
    const report = checkDocuments([MAIN], { readDocument });
    expect(report.files).toEqual(['main.shade.ts', ...linked]);
    const fromCompiler = compiled.diagnostics.map((d) => `${d.fileName.slice(3)} ${d.code}`);
    const fromEditor = report.diagnostics.map((d) => `${d.file} ${d.code}`);
    expect(fromEditor.sort()).toEqual(fromCompiler.sort());
  });

  it('refuses the directive after an as const in both halves of the file itself', () => {
    bothRefuse(`const K = 1. as const\n"use typeshade";\n${BODY}`, 'TS8069', afterStatement);
  });
});

describe('the directive reads before initCompiler() in a host with no native binary', () => {
  afterEach(() => {
    resetCompilerTransport();
  });

  it('answer, while compile() and the editor report TS8081', () => {
    resetCompilerTransport();
    const restore = replaceCompilerHost(browserLikeHost());
    try {
      const source = `"use typeshade";\n${BODY}`;
      expect(isTypeshadeSource(source)).toBe(true);
      expect(hasUseTypeshadeDirective(source)).toBe(true);
      expect(findUseTypeshadeDirective(source)).toEqual({ start: 0, length: 16 });
      expect(isTypeshadeSource(BODY)).toBe(false);
      bothRefuse(
        source,
        'TS8081',
        "The compiler is not initialized in this host. Compile at build time with 'typeshade/vite'. A page that compiles at run time, such as a playground, calls 'await initCompiler()' from 'typeshade/wasm' once before compile().",
      );
    } finally {
      restore();
    }
    bothTake(`"use typeshade";\n${BODY}`);
  });
});
