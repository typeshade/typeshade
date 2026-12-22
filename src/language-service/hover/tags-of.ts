import type { JSDocComment, Node, NodeArray } from 'typescript/ast';
import { getJSDocCommentsAndTags, getTextOfJSDocComment } from 'typescript/ast';
import { isIdentifier, isJSDoc, isJSDocParameterTag } from 'typescript/ast/is';
import type { JSDocTagInfo } from 'typescript/sync';
import type { HoverTag } from './name-model.js';
import { isNamedTag } from './render-name.js';

const LINK = /\{@link(?:code|plain)? ([^}]*)\}/g;

const URL_START = /^[a-z][\w+.-]*:\/\//i;

function markdownLink(linkText: string): string {
  const split = /^(\S+)\s+([\s\S]*)$/.exec(linkText.trim());
  const [url, text] = split === null ? [linkText.trim(), linkText.trim()] : [split[1]!, split[2]!];
  return `[${text.replace(/^\|\s*/, '')}](${url})`;
}

function linkText(inner: string): string {
  if (URL_START.test(inner)) return markdownLink(inner);
  const split = /^(\S+)\s*([\s\S]*)$/.exec(inner.trim());
  if (split === null) return '';
  const rest = split[2]!;
  return `\`${split[1]!}\`${rest === '' ? '' : markdownLink(rest)}`;
}

const KEEPS_LINES = /\n\s*\n|```|\n\s*(?:[-*>]|\d+\.)\s/;

function unwrapped(text: string): string {
  return KEEPS_LINES.test(text) ? text : text.replace(/\s*\n\s*/g, ' ');
}

export function documentationText(text: string | undefined): string {
  return unwrapped((text ?? '').replace(LINK, (_all, inner: string) => linkText(inner)).trim());
}

const commentText = (comment: string | NodeArray<JSDocComment> | undefined): string =>
  documentationText(getTextOfJSDocComment(comment));

function withoutLeadingHyphen(text: string): string {
  return text.replace(/^-\s+/, '');
}

function namedTag(name: string, text: string): HoverTag {
  const split = /^(\S+)\s*([\s\S]*)$/.exec(text);
  return split === null
    ? { name, text }
    : { name, parameter: split[1]!, text: withoutLeadingHyphen(split[2]!) };
}

export function tagsOfInfos(tags: readonly JSDocTagInfo[]): readonly HoverTag[] {
  return tags.map((tag): HoverTag => {
    const text = documentationText(tag.text);
    return isNamedTag(tag.name) ? namedTag(tag.name, text) : { name: tag.name, text };
  });
}

const docsOf = (declaration: Node) => getJSDocCommentsAndTags(declaration).filter(isJSDoc);

export function documentationOfDeclaration(declaration: Node | undefined): string {
  if (declaration === undefined) return '';
  return docsOf(declaration)
    .map((doc) => commentText(doc.comment))
    .filter((text) => text !== '')
    .join('\n');
}

export function tagsOfDeclaration(declaration: Node | undefined): readonly HoverTag[] {
  if (declaration === undefined) return [];
  return docsOf(declaration).flatMap((doc) =>
    (doc.tags ?? []).map((tag): HoverTag => {
      const name = tag.tagName.text;
      const text = commentText(tag.comment);
      if (isJSDocParameterTag(tag) && isIdentifier(tag.name)) {
        return { name, parameter: tag.name.text, text: withoutLeadingHyphen(text) };
      }
      return isNamedTag(name) ? namedTag(name, text) : { name, text };
    }),
  );
}
