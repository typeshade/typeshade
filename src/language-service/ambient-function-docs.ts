import ts from 'typescript';
import { SHADE_DTS } from './ambient.js';
import { FUNCTION_DOCS } from './docs.js';

export interface DeclaredLink {
  readonly url: string;
  readonly text: string;
}

export interface DeclaredDoc {
  readonly name: string;
  readonly node: ts.FunctionDeclaration;
  readonly summary: string;
  readonly typeParams: readonly { readonly name: string; readonly text: string }[];
  readonly params: readonly { readonly name: string; readonly text: string }[];
  readonly returns: string | undefined;
  readonly remarks: string | undefined;
  readonly tagOrder: readonly string[];
  readonly see: readonly DeclaredLink[];
}

export const readText = (comment: ts.JSDocTag['comment']): string =>
  ts.getTextOfJSDocComment(comment) ?? '';

export function linkOf(link: ts.JSDocLink): DeclaredLink {
  const [url = '', ...text] = `${link.name?.getText() ?? ''}${link.text}`.split('|');
  return { url: url.trim(), text: text.join('|').trim() };
}

function seeLinks(tag: ts.JSDocTag): DeclaredLink[] {
  const parts = Array.isArray(tag.comment) ? (tag.comment as ts.NodeArray<ts.JSDocComment>) : [];
  return parts.filter((part): part is ts.JSDocLink => ts.isJSDocLink(part)).map(linkOf);
}

export function docOfDeclaration(node: ts.FunctionDeclaration): DeclaredDoc {
  const tags = ts.getJSDocTags(node);
  const named = (tag: ts.JSDocTag): { name: string; text: string } => {
    const [name = '', ...rest] = readText(tag.comment).split(/\s+/);
    return { name, text: rest.join(' ') };
  };
  const summaryOf = (node as { jsDoc?: readonly ts.JSDoc[] }).jsDoc?.at(-1)?.comment;
  const single = (tagName: string): ts.JSDocTag | undefined =>
    tags.find((t) => t.tagName.text === tagName);
  return {
    name: node.name!.text,
    node,
    summary: readText(summaryOf),
    typeParams: tags.filter((t) => t.tagName.text === 'typeParam').map(named),
    params: tags.filter(ts.isJSDocParameterTag).map((t) => ({
      name: t.name.getText(),
      text: readText(t.comment),
    })),
    returns: single('returns') === undefined ? undefined : readText(single('returns')!.comment),
    remarks: single('remarks') === undefined ? undefined : readText(single('remarks')!.comment),
    tagOrder: tags.map((t) => t.tagName.text),
    see: tags.filter(ts.isJSDocSeeTag).flatMap(seeLinks),
  };
}

export const parseDts = (text: string): ts.SourceFile =>
  ts.createSourceFile('shade.d.ts', text, ts.ScriptTarget.Latest, true);

export function functionDeclarations(text: string = SHADE_DTS): ts.FunctionDeclaration[] {
  return parseDts(text).statements.filter(
    (s): s is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(s) &&
      s.name !== undefined &&
      Object.hasOwn(FUNCTION_DOCS, s.name.text),
  );
}
