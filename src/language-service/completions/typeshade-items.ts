import { ATTRIBUTE_DOCS } from '../docs.js';
import type { TypeshadeCompletionItem } from '../types.js';

const VECTOR_SNIPPETS: readonly {
  readonly label: string;
  readonly insertText: string;
}[] = [
  { label: 'vec2', insertText: 'vec2(${1:x}, ${2:y})' },
  { label: 'vec3', insertText: 'vec3(${1:x}, ${2:y}, ${3:z})' },
  { label: 'vec4', insertText: 'vec4(${1:x}, ${2:y}, ${3:z}, ${4:w})' },
];

export function attributeItem(name: string): TypeshadeCompletionItem {
  const documentation = ATTRIBUTE_DOCS[name];
  return {
    label: `@${name}`,
    kind: 'attribute',
    detail: 'TypeShade attribute',
    ...(documentation === undefined ? {} : { documentation }),
  };
}

export const VECTOR_SNIPPET_ITEMS: readonly TypeshadeCompletionItem[] = VECTOR_SNIPPETS.map(
  (snippet) => ({
    label: snippet.label,
    kind: 'snippet',
    detail: `Construct a ${snippet.label} value`,
    insertText: snippet.insertText,
    insertTextFormat: 'snippet',
  }),
);
