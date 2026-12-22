import type { TypeshadeCompletionItem } from '../types.js';
import { attributeDetails, type CompletionDetails } from './builtin-details.js';

export const VECTOR_SNIPPETS: readonly {
  readonly label: string;
  readonly insertText: string;
}[] = [
  { label: 'vec2', insertText: 'vec2(${1:x}, ${2:y})' },
  { label: 'vec3', insertText: 'vec3(${1:x}, ${2:y}, ${3:z})' },
  { label: 'vec4', insertText: 'vec4(${1:x}, ${2:y}, ${3:z}, ${4:w})' },
];

export function attributeItem(name: string): TypeshadeCompletionItem {
  return { label: `@${name}`, kind: 'attribute', ...attributeDetails(name) };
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
