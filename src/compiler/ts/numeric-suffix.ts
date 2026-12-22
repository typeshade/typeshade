// Implements: Rule 5.1, Rule 12.5 (docs/language-design.md; traced in reqs/).

import type { Node, SourceFile } from 'typescript/ast';
import { isNumericLiteral } from 'typescript/ast/is';
import { fileRunTable } from './source-file/run-state.js';

export interface NumericSuffix {
  readonly literalStart: number;
  readonly suffixStart: number;
  readonly literal: string;
}

const SUFFIX_LETTERS = 'uifh';
const IDENTIFIER_PART = /[\p{ID_Continue}$‌‍]/u;

const found = fileRunTable<readonly NumericSuffix[]>();

export function numericSuffixesOf(sourceFile: SourceFile): readonly NumericSuffix[] {
  const cached = found.get(sourceFile);
  if (cached !== undefined) return cached;
  const text = sourceFile.text;
  const suffixes: NumericSuffix[] = [];
  const visit = (node: Node): void => {
    if (isNumericLiteral(node)) {
      const end = node.end;
      const letter = text[end];
      if (
        letter !== undefined &&
        SUFFIX_LETTERS.includes(letter) &&
        !IDENTIFIER_PART.test(text[end + 1] ?? ' ')
      ) {
        suffixes.push({
          literalStart: node.getStart(sourceFile),
          suffixStart: end,
          literal: text.slice(node.getStart(sourceFile), end),
        });
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  found.set(sourceFile, suffixes);
  return suffixes;
}

export function isNumericSuffixAt(sourceFile: SourceFile, start: number): boolean {
  return numericSuffixesOf(sourceFile).some((s) => s.suffixStart === start);
}

export function isNumericSuffixName(sourceFile: SourceFile, name: string): boolean {
  return numericSuffixesOf(sourceFile).some((s) => sourceFile.text[s.suffixStart] === name);
}

export function numericSuffixMessage(sourceFile: SourceFile, suffix: NumericSuffix): string {
  const written = `${suffix.literal}${sourceFile.text[suffix.suffixStart]}`;
  return `A number has no type suffix. Write "${suffix.literal}" in place of "${written}": its type comes from where it is used.`;
}
