import type { HoverName, HoverTag } from './name-model.js';

const NAMED_TAGS: ReadonlySet<string> = new Set(['param', 'typeParam', 'template']);

export function renderTag(tag: HoverTag): string {
  const label = `*@${tag.name}*`;
  const named = tag.parameter === undefined ? label : `${label} \`${tag.parameter}\``;
  if (tag.text === '') return named;
  return tag.text.includes('\n') ? `${named}  \n${tag.text}` : `${named} — ${tag.text}`;
}

export function renderTags(tags: readonly HoverTag[]): readonly string[] {
  return tags.filter((tag) => tag.name !== 'remarks').map(renderTag);
}

export function documentationSections(name: Pick<HoverName, 'documentation' | 'tags'>): string {
  return [name.documentation, ...renderTags(name.tags)].filter((s) => s !== '').join('\n\n');
}

export function renderHoverName(name: HoverName): string {
  return [`\`\`\`ts\n${name.signature}\n\`\`\``, ...name.facts, documentationSections(name)]
    .filter((s) => s !== '')
    .join('\n\n');
}

export const isNamedTag = (name: string): boolean => NAMED_TAGS.has(name);
