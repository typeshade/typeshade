import * as prettier from 'prettier';
import type { Node } from 'typescript/ast';
import { LanguageVariant, SyntaxKind } from 'typescript/ast';
import { isDecorator } from 'typescript/ast/is';
import { createScanner } from 'typescript/ast/scanner';
import { parseSource } from './parse-source.js';
import plugin from './prettier-plugin.js';
import type { TypeShadePlugin } from './plugin.js';

export interface Formatter {
  format(text: string, options?: prettier.Options): Promise<string>;
}

export function formatterOf(
  core: Pick<typeof prettier, 'format'>,
  typeshade: TypeShadePlugin,
  fixed: prettier.Options = {},
): Formatter {
  return {
    format: (text, options = {}) =>
      core.format(text, { filepath: 'water.shade.ts', ...fixed, ...options, plugins: [typeshade] }),
  };
}

export const typeshadeFormatter = formatterOf(prettier, plugin);

export function decoratorCount(text: string): number {
  const sourceFile = parseSource('a.ts', text);
  let count = 0;
  const visit = (node: Node): void => {
    if (isDecorator(node)) count++;
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return count;
}

export function commentTexts(text: string): string[] {
  const scanner = createScanner(false, LanguageVariant.Standard, text);
  const comments: string[] = [];
  for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) {
    if (kind === SyntaxKind.SingleLineCommentTrivia || kind === SyntaxKind.MultiLineCommentTrivia) {
      comments.push(scanner.getTokenText().replace(/\s+/g, ' ').trim());
    }
  }
  return comments;
}
