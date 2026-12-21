import * as prettier from 'prettier';
import ts from 'typescript';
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
  const sourceFile = ts.createSourceFile('a.ts', text, ts.ScriptTarget.Latest, true);
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isDecorator(node)) count++;
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return count;
}

export function commentTexts(text: string): string[] {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    text,
  );
  const comments: string[] = [];
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    if (
      kind === ts.SyntaxKind.SingleLineCommentTrivia ||
      kind === ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      comments.push(scanner.getTokenText().replace(/\s+/g, ' ').trim());
    }
  }
  return comments;
}
