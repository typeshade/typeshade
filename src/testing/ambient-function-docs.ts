import { getJSDocTags, getTextOfJSDocComment } from 'typescript/ast';
import type {
  FunctionDeclaration,
  Identifier,
  JSDoc,
  JSDocComment,
  JSDocLink,
  JSDocTag,
  MethodSignatureDeclaration,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  isFunctionDeclaration,
  isJSDocLink,
  isJSDocParameterTag,
  isJSDocSeeTag,
} from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { SHADE_DTS } from '../language-service/ambient.js';
import { FUNCTION_DOCS } from '../language-service/docs.js';
import { WGSL_FUNCTION_ANCHORS } from '../language-service/wgsl-spec/anchors.js';

export interface DeclaredLink {
  readonly url: string;
  readonly text: string;
}

export type DeclaredNode = FunctionDeclaration | MethodSignatureDeclaration;

export interface DeclaredDoc {
  readonly name: string;
  readonly node: DeclaredNode;
  readonly summary: string;
  readonly typeParams: readonly { readonly name: string; readonly text: string }[];
  readonly params: readonly { readonly name: string; readonly text: string }[];
  readonly returns: string | undefined;
  readonly remarks: string | undefined;
  readonly tagOrder: readonly string[];
  readonly see: readonly DeclaredLink[];
}

export const readText = (comment: JSDocTag['comment']): string =>
  getTextOfJSDocComment(comment) ?? '';

export function linkOf(link: JSDocLink): DeclaredLink {
  const [url = '', ...text] = `${link.name?.getText() ?? ''}${link.text}`.split('|');
  return { url: url.trim(), text: text.join('|').trim() };
}

function seeLinks(tag: JSDocTag): DeclaredLink[] {
  const parts: readonly JSDocComment[] = Array.isArray(tag.comment) ? tag.comment : [];
  return parts.filter(isJSDocLink).map(linkOf);
}

export function seeLinksOf(node: Node): DeclaredLink[] {
  return getJSDocTags(node).filter(isJSDocSeeTag).flatMap(seeLinks);
}

export function docOfDeclaration(node: DeclaredNode): DeclaredDoc {
  const tags = getJSDocTags(node);
  const named = (tag: JSDocTag): { name: string; text: string } => {
    const [name = '', ...rest] = readText(tag.comment).split(/\s+/);
    return { name, text: rest.join(' ') };
  };
  const summaryOf = (node as { jsDoc?: readonly JSDoc[] }).jsDoc?.at(-1)?.comment;
  const single = (tagName: string): JSDocTag | undefined =>
    tags.find((t) => t.tagName.text === tagName);
  return {
    name: (node.name as Identifier).text,
    node,
    summary: readText(summaryOf),
    typeParams: tags.filter((t) => t.tagName.text === 'typeParam').map(named),
    params: tags.filter(isJSDocParameterTag).map((t) => ({
      name: t.name.getText(),
      text: readText(t.comment),
    })),
    returns: single('returns') === undefined ? undefined : readText(single('returns')!.comment),
    remarks: single('remarks') === undefined ? undefined : readText(single('remarks')!.comment),
    tagOrder: tags.map((t) => t.tagName.text),
    see: seeLinksOf(node),
  };
}

export const parseDts = (text: string): SourceFile => parseSourceFile('shade.d.ts', text);

export function functionDeclarations(text: string = SHADE_DTS): FunctionDeclaration[] {
  return parseDts(text).statements.filter(
    (s): s is FunctionDeclaration =>
      isFunctionDeclaration(s) && s.name !== undefined && Object.hasOwn(FUNCTION_DOCS, s.name.text),
  );
}

const FAMILIES: readonly (readonly [string, RegExp])[] = [
  ['subgroup', /^subgroup/],
  ['texture', /^texture/],
  ['atomic', /^atomic/],
  ['packing', /^(pack|unpack)/],
  ['constructor', /^(vec[234]|mat\d|f32$|i32$|u32$|bool$|f16$|f64$)/],
  ['specification builtin', /./],
];

export const DECLARATION_FAMILIES: readonly string[] = [...FAMILIES.map(([f]) => f), 'extension'];

export function declarationFamily(name: string): string {
  const [family] = FAMILIES.find(([, pattern]) => pattern.test(name))!;
  return family === 'specification builtin' && !Object.hasOwn(WGSL_FUNCTION_ANCHORS, name)
    ? 'extension'
    : family;
}
