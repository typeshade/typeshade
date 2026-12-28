import type { Identifier, Node, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { WGSL_BUILTIN_NAMES } from '../ambient.js';
import { DECORATOR_NAMES } from '../completions/decorator-names.js';
import { ATTRIBUTE_DOCS, BUILTIN_DOCS, TYPE_DOCS } from '../docs.js';
import { wordSpan } from '../positions.js';
import { attributeHover, builtinValueHover, typeNameHover } from './ambient-names.js';
import type { HoverName } from './name-model.js';
import { isAttributeName, isBuiltinStringLiteral, isTypeName } from './syntax-kinds.js';

export interface EarlyHover {
  readonly name: HoverName;
  readonly span: { readonly start: number; readonly length: number };
}

export function earlyHoverName(
  sourceFile: SourceFile,
  node: Node,
  offset: number,
  namesLibrary: (name: Identifier) => boolean,
): EarlyHover | undefined {
  if (
    isBuiltinStringLiteral(node) &&
    WGSL_BUILTIN_NAMES.includes(node.text) &&
    BUILTIN_DOCS[node.text]
  ) {
    return {
      name: builtinValueHover(node.text),
      span: { start: node.getStart() + 1, length: node.text.length },
    };
  }
  if (isAttributeName(node) && DECORATOR_NAMES.includes(node.text) && ATTRIBUTE_DOCS[node.text]) {
    return {
      name: attributeHover(node.text),
      span: { start: node.getStart(), length: node.getWidth() },
    };
  }
  if (isTypeName(node) && TYPE_DOCS[node.text] && namesLibrary(node)) {
    return {
      name: typeNameHover(node.text),
      span: { start: node.getStart(), length: node.getWidth() },
    };
  }
  const span = wordSpan(sourceFile.text, offset);
  const word = sourceFile.text.slice(span.start, span.start + span.length);
  if (TYPE_DOCS[word] !== undefined && !isIdentifier(node)) {
    return { name: typeNameHover(word), span };
  }
  return undefined;
}
