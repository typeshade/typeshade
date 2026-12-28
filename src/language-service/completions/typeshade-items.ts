import type { Node, SourceFile } from 'typescript/ast';
import { isDecorator } from 'typescript/ast/is';
import { positionAt } from '../positions.js';
import type { TypeshadeCompletionItem, TypeshadeTextEdit } from '../types.js';
import { attributeDetails, type CompletionDetails } from './builtin-details.js';
import { decoratorNamesAt } from './decorator-names.js';

export const VECTOR_SNIPPETS: readonly {
  readonly label: string;
  readonly insertText: string;
}[] = [
  { label: 'vec2', insertText: 'vec2(${1:x}, ${2:y})' },
  { label: 'vec3', insertText: 'vec3(${1:x}, ${2:y}, ${3:z})' },
  { label: 'vec4', insertText: 'vec4(${1:x}, ${2:y}, ${3:z}, ${4:w})' },
];

const NAME_PART = /[A-Za-z0-9_$]/;

function attributeEdit(
  sourceFile: SourceFile,
  slot: Node,
  offset: number,
): (name: string) => TypeshadeTextEdit {
  const { text } = sourceFile;
  let start = offset;
  let end = offset;
  while (start > 0 && NAME_PART.test(text[start - 1]!)) start--;
  while (end < text.length && NAME_PART.test(text[end]!)) end++;
  const written = decoratorNamesAt(slot);
  if (!written.includes(text.slice(start, end))) end = offset;
  let node: Node | undefined = slot;
  while (node !== undefined && !isDecorator(node)) node = node.parent;
  const typed = node !== undefined && node.getStart(sourceFile) < start;
  const touches = typed && text[start - 1] === '@';
  const from = touches ? start - 1 : start;
  const range = { start: positionAt(text, from), end: positionAt(text, end) };
  return (name) => ({ range, newText: typed && !touches ? name : `@${name}` });
}

export function attributeItems(
  sourceFile: SourceFile,
  slot: Node,
  offset: number,
): TypeshadeCompletionItem[] {
  const edit = attributeEdit(sourceFile, slot, offset);
  return decoratorNamesAt(slot).map((name) => {
    const textEdit = edit(name);
    return {
      label: `@${name}`,
      kind: 'attribute',
      ...attributeDetails(name),
      insertText: textEdit.newText,
      textEdit,
    };
  });
}

export function vectorSnippetItem(
  snippet: (typeof VECTOR_SNIPPETS)[number],
  details: CompletionDetails,
): TypeshadeCompletionItem {
  return {
    label: snippet.label,
    kind: 'snippet',
    ...details,
    insertText: snippet.insertText,
    insertTextFormat: 'snippet',
  };
}
