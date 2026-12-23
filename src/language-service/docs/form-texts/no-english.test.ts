import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import {
  isNoSubstitutionTemplateLiteral,
  isStringLiteral,
  isTemplateHead,
  isTemplateMiddle,
  isTemplateTail,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../../compiler/ts/program/source-file.js';
import { FORM_TEXT_FAMILIES } from './index.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PINNED_REASONS_OF_THE_FORMS_TEST = 'no-spec-names.ts';
const WORDS_IN_A_ROW = /(?<![\w-])[A-Za-z]+ [a-z]+(?![\w-])/;
const LONE_CONJUNCTION = /^,? ?(?:and|or) $|^ (?:and|or) /;
const IDENTIFIERS: ReadonlySet<string> = new Set([
  'specification builtin',
  'opaque:no spec type',
  'no WGSL function',
  'no overload',
  'more than one overload',
  'a type outside the matcher',
]);

const formKeys = Object.values(FORM_TEXT_FAMILIES).flatMap((texts) => Object.keys(texts));

const isText = (node: Node) =>
  isStringLiteral(node) ||
  isNoSubstitutionTemplateLiteral(node) ||
  isTemplateHead(node) ||
  isTemplateMiddle(node) ||
  isTemplateTail(node);

function textsOf(path: string, source: string): string[] {
  const found: string[] = [];
  const visit = (node: Node): void => {
    if (isText(node)) found.push((node as Node & { readonly text: string }).text);
    node.forEachChild(visit);
  };
  visit(parseSourceFile(path, source));
  return found;
}

const isEnglish = (text: string): boolean =>
  (WORDS_IN_A_ROW.test(text) || LONE_CONJUNCTION.test(text)) &&
  !IDENTIFIERS.has(text) &&
  !formKeys.some((key) => key.includes(text));

const sources = readdirSync(HERE, { recursive: true, encoding: 'utf8' }).filter(
  (file) =>
    file.endsWith('.ts') && !file.endsWith('.test.ts') && file !== PINNED_REASONS_OF_THE_FORMS_TEST,
);

describe('form-texts/', () => {
  it('finds a sentence, a conjunction of a list, and no form key or identifier', () => {
    const seen = textsOf(
      'a.ts',
      "const a = 'The first point.'; const b = `${x} or ${y}`; const c = `vec${n}f64`;",
    ).filter(isEnglish);
    expect(seen).toEqual(['The first point.', ' or ']);
  });

  it('holds no English sentence: the texts are in docs/text/en/forms/', () => {
    expect(sources.length).toBeGreaterThan(20);
    const english = sources.flatMap((file) => {
      const path = join(HERE, file);
      return textsOf(path, readFileSync(path, 'utf8'))
        .filter(isEnglish)
        .map((text) => `${relative(HERE, path)}: ${text}`);
    });
    expect(english).toEqual([]);
  });
});
