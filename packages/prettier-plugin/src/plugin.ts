import type { Doc, Parser, Plugin, Printer, SupportLanguage } from 'prettier';
import type { EstreeNode } from './estree.js';
import { AST_FORMAT, createParser } from './parser.js';
import { createPrinter, type AddTrailingComment, type DocBuilders } from './printer.js';

export const PARSER_NAME = 'typeshade';

export interface PrettierParts {
  typescript: { parsers: { typescript: Parser } };
  estree: { printers: { estree: Printer } };
  builders: { hardline: Doc; join(separator: Doc, docs: Doc[]): Doc };
  addTrailingComment: AddTrailingComment;
}

export interface TypeShadePlugin extends Plugin<EstreeNode> {
  languages: SupportLanguage[];
  parsers: Record<string, Parser<EstreeNode>>;
  printers: Record<string, Printer<EstreeNode>>;
}

export function createPlugin(parts: PrettierParts): TypeShadePlugin {
  const builders: DocBuilders = parts.builders;
  return {
    languages: [
      {
        name: 'TypeShade',
        parsers: [PARSER_NAME],
        extensions: ['.shade.ts'],
        vscodeLanguageIds: ['typescript'],
      },
    ],
    parsers: {
      [PARSER_NAME]: createParser(parts.typescript.parsers.typescript as Parser<EstreeNode>),
    },
    printers: {
      [AST_FORMAT]: createPrinter(
        parts.estree.printers.estree as Printer<EstreeNode>,
        builders,
        parts.addTrailingComment,
      ),
    },
  };
}
