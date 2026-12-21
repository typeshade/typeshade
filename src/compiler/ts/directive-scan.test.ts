// Verifies: Rule 3.1 (docs/language-design.md; traced in reqs/).

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ScriptKind } from 'typescript/ast';
import { afterEach, describe, expect, it } from 'vitest';
import type { TextSpan } from '../../core/text-span.js';
import { browserLikeHost } from '../../testing/browser-like-host.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import {
  findUseTypeshadeDirective,
  hasUseTypeshadeDirective,
  isUseTypeshadeDirective,
} from './directive.js';
import { directiveSpans } from './directive-scan.js';
import { isDirectiveStatement } from './directive-statement.js';
import { replaceCompilerHost } from './program/compiler-host.js';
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
];

describe('the directive read by the scanner', () => {
  it.each(EDGES)('agrees with the parse on %s', (_what, text) => {
    expect(scannedSpans(text)).toEqual(parsedSpans(text));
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
    const span = findUseTypeshadeDirective(text, 'a.shade.ts');
    expect(span).toEqual({ start: 6, length: 16 });
    expect(isUseTypeshadeDirective(text, span!)).toBe(true);
    expect(isUseTypeshadeDirective(text, { start: 6, length: 15 })).toBe(false);
    expect(hasUseTypeshadeDirective(`${BODY}`, 'a.ts')).toBe(false);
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
      expect(hasUseTypeshadeDirective(source, 'a.shade.ts')).toBe(true);
      expect(findUseTypeshadeDirective(source, 'a.shade.ts')).toEqual({ start: 0, length: 16 });
      expect(isTypeshadeSource(BODY)).toBe(false);
      bothRefuse(
        source,
        'TS8081',
        "The compiler is not initialized in this host. Call 'await initCompiler()' from 'typeshade/wasm' once before compile().",
      );
    } finally {
      restore();
    }
    bothTake(`"use typeshade";\n${BODY}`);
  });
});
