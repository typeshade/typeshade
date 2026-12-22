import type { Decorator } from 'typescript/ast';
import { LanguageVariant, SyntaxKind } from 'typescript/ast';
import { createScanner } from 'typescript/ast/scanner';
import type { WrittenDecorator } from './hosts.js';

function writtenAt(text: string, start: number): string {
  const name = /^@[\w$.]*/.exec(text.slice(start))?.[0] ?? '@';
  let end = start + name.length;
  if (text[end] !== '(') return name;
  for (let depth = 0; end < text.length; end++) {
    if (text[end] === '(') depth++;
    else if (text[end] === ')' && --depth === 0) return text.slice(start, end + 1);
  }
  return name;
}

export function strayDecorator(
  text: string,
  found: readonly Decorator[],
): WrittenDecorator | undefined {
  const placed = new Set(found.map((d) => d.getStart()));
  const scanner = createScanner(false, LanguageVariant.Standard, text);
  for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) {
    const start = scanner.getTokenStart();
    if (kind === SyntaxKind.AtToken && !placed.has(start)) {
      return { text: writtenAt(text, start), start, source: text };
    }
  }
  return undefined;
}
