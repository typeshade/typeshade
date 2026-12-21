import ts from 'typescript';
import type { HoverTag } from './name-model.js';
import { isNamedTag } from './render-name.js';

const LINK_OPENERS: ReadonlySet<string> = new Set(['{@link ', '{@linkcode ', '{@linkplain ']);

function markdownLink(linkText: string): string {
  const split = /^(\S+)\s+([\s\S]*)$/.exec(linkText.trim());
  const [url, text] = split === null ? [linkText.trim(), linkText.trim()] : [split[1]!, split[2]!];
  return `[${text.replace(/^\|\s*/, '')}](${url})`;
}

export function textOfParts(parts: readonly ts.SymbolDisplayPart[]): string {
  let out = '';
  for (const part of parts) {
    if (part.kind === 'linkText') out += markdownLink(part.text);
    else if (part.kind === 'linkName') out += `\`${part.text}\``;
    else if (part.kind === 'link')
      out += LINK_OPENERS.has(part.text) || part.text === '}' ? '' : part.text;
    else out += part.text;
  }
  return unwrapped(out.trim());
}

const KEEPS_LINES = /\n\s*\n|```|\n\s*(?:[-*>]|\d+\.)\s/;

function unwrapped(text: string): string {
  return KEEPS_LINES.test(text) ? text : text.replace(/\s*\n\s*/g, ' ');
}

function withoutLeadingHyphen(text: string): string {
  return text.replace(/^-\s+/, '');
}

export function tagsOf(tags: readonly ts.JSDocTagInfo[] | undefined): readonly HoverTag[] {
  return (tags ?? []).map((tag): HoverTag => {
    const parts = tag.text ?? [];
    if (!isNamedTag(tag.name)) return { name: tag.name, text: textOfParts(parts) };
    const [first, ...rest] = parts;
    if (first?.kind === 'parameterName') {
      return {
        name: tag.name,
        parameter: first.text,
        text: withoutLeadingHyphen(textOfParts(rest)),
      };
    }
    const text = textOfParts(parts);
    const split = /^(\S+)\s*([\s\S]*)$/.exec(text);
    return split === null
      ? { name: tag.name, text }
      : {
          name: tag.name,
          parameter: split[1]!,
          text: withoutLeadingHyphen(split[2]!),
        };
  });
}

export const documentationOf = (parts: readonly ts.SymbolDisplayPart[] | undefined): string =>
  textOfParts(parts ?? []);
