import type { Node, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { WGSL_BUILTIN_NAMES } from '../ambient.js';
import { DECORATOR_NAMES } from '../completions/decorator-names.js';
import { ATTRIBUTE_DOCS, BUILTIN_DOCS, TYPE_DOCS } from '../docs.js';
import { rangeForSpan, wordSpan } from '../positions.js';
import type { TypeshadeHover } from '../types.js';
import { isAttributeName, isBuiltinStringLiteral, isTypeName } from './syntax-kinds.js';

export function documentedWordAt(
  sourceFile: SourceFile,
  node: Node,
  offset: number,
): TypeshadeHover | undefined {
  if (isBuiltinStringLiteral(node) && WGSL_BUILTIN_NAMES.includes(node.text)) {
    const doc = BUILTIN_DOCS[node.text];
    if (doc) {
      const span = { start: node.getStart() + 1, length: node.text.length };
      return { contents: `\`${node.text}\` — ${doc}`, range: rangeForSpan(sourceFile.text, span) };
    }
  }
  if (isAttributeName(node) && DECORATOR_NAMES.includes(node.text)) {
    const doc = ATTRIBUTE_DOCS[node.text];
    if (doc) {
      const span = { start: node.getStart(), length: node.getWidth() };
      return { contents: `\`@${node.text}\` — ${doc}`, range: rangeForSpan(sourceFile.text, span) };
    }
  }
  if (isTypeName(node) && TYPE_DOCS[node.text]) {
    const span = { start: node.getStart(), length: node.getWidth() };
    return {
      contents: `\`${node.text}\` — ${TYPE_DOCS[node.text]}`,
      range: rangeForSpan(sourceFile.text, span),
    };
  }
  const span = wordSpan(sourceFile.text, offset);
  const word = sourceFile.text.slice(span.start, span.start + span.length);
  if (TYPE_DOCS[word] !== undefined && !isIdentifier(node)) {
    return {
      contents: `\`${word}\` — ${TYPE_DOCS[word]}`,
      range: rangeForSpan(sourceFile.text, span),
    };
  }
  return undefined;
}
