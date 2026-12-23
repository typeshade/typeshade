import type { Declaration, Node, SourceFile } from 'typescript/ast';
import { getTouchingPropertyName, SyntaxKind } from 'typescript/ast';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import { isIdentifier, isNewExpression, isPrivateIdentifier } from 'typescript/ast/is';
import { isRemoteNode, SymbolFlags, type Symbol } from 'typescript/sync';
import {
  documentationOfDeclaration,
  documentationText,
  tagsOfDeclaration,
  tagsOfInfos,
} from '../hover/tags-of.js';
import type { HoverTag } from '../hover/name-model.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeTextSpan } from '../types.js';
import { contextualPropertiesOf } from './contextual-property.js';
import { symbolAtToken } from './token-symbol.js';
import { effectiveFlagsOf } from './symbol-flags.js';
import { displayLine } from './display-line.js';
import { nameText, typeText } from './display-text.js';
import { meaningOf } from './meaning.js';
import type { CalledLine, Subject } from './subject.js';

export interface QuickInfo {
  readonly display: string;
  readonly valueName: string | undefined;
  readonly documentation: string;
  readonly tags: readonly HoverTag[];
  readonly span: TypeshadeTextSpan;
  readonly property: boolean;
  readonly owner: string | undefined;
  readonly located: Symbol | undefined;
  readonly symbol: Symbol | undefined;
  readonly declarations: readonly Declaration[];
}

const OWNED_WORDS: readonly string[] = ['(property)', '(getter)', '(setter)'];

const sameNode = (a: Node, b: Node): boolean =>
  a.pos === b.pos && a.end === b.end && a.kind === b.kind;

function subjectOf(
  view: ProgramView,
  node: Node,
  symbol: Symbol,
  declarations: readonly Declaration[],
  called: CalledLine | undefined,
): Subject {
  const named = declarations.find((d) => {
    const name = getNameOfDeclaration(d);
    return name !== undefined && sameNode(name, node);
  });
  const at = isRemoteNode(node) ? node : node.parent;
  return {
    node: at,
    symbol,
    flags: effectiveFlagsOf(view, symbol, at),
    meaning: meaningOf(node),
    declaration: named ?? declarations[0],
    named: named !== undefined,
    aliasName: undefined,
    called,
  };
}

const writtenDocumentationOf = (declarations: readonly Node[]): string =>
  declarations
    .map(documentationOfDeclaration)
    .filter((text) => text !== '')
    .join('\n');

const writtenDocumentation = (view: ProgramView, symbol: Symbol): string =>
  writtenDocumentationOf(
    symbol.declarations.flatMap((handle) => handle.resolve(view.project) ?? []),
  );

function documentationOf(
  view: ProgramView,
  subject: Subject,
  signatureOwner: Node | undefined,
  declarations: readonly Node[],
): string {
  const own = documentationOfDeclaration(signatureOwner);
  if (own !== '') return own;
  const { checker } = view;
  const written = writtenDocumentationOf(declarations);
  if (written !== '') return written;
  const direct = checker.getDocumentationCommentOfSymbol(subject.symbol);
  if (direct !== '' || !(subject.symbol.flags & SymbolFlags.Alias))
    return documentationText(direct);
  const aliased = checker.getAliasedSymbol(subject.symbol);
  const writtenAliased = writtenDocumentation(view, aliased);
  return writtenAliased !== ''
    ? writtenAliased
    : documentationText(checker.getDocumentationCommentOfSymbol(aliased));
}

function tagsOf(
  view: ProgramView,
  subject: Subject,
  signatureOwner: Node | undefined,
): readonly HoverTag[] {
  const own = tagsOfDeclaration(signatureOwner);
  return own.length > 0 || (signatureOwner !== undefined && subject.symbol.declarations.length > 1)
    ? own
    : tagsOfInfos(view.checker.getJsDocTagsOfSymbol(subject.symbol));
}

function ownerOf(view: ProgramView, subject: Subject): string | undefined {
  const qualified = nameText(view, subject.symbol, subject.node);
  const suffix = `.${subject.symbol.name}`;
  return qualified.endsWith(suffix) ? qualified.slice(0, -suffix.length) : undefined;
}

function nodeForQuickInfo(node: Node): Node {
  const parent = node.parent;
  return parent !== undefined && isNewExpression(parent) && node.pos === parent.pos
    ? parent.expression
    : node;
}

function spanOf(node: Node, sourceFile: SourceFile): TypeshadeTextSpan {
  const start = node.getStart(sourceFile);
  return { start, length: node.getEnd() - start };
}

function typeOnlyInfo(view: ProgramView, node: Node, sourceFile: SourceFile): QuickInfo {
  const type = view.checker.getTypeAtLocation(node);
  const symbol = type.getSymbol();
  return {
    display:
      node.kind === SyntaxKind.ThisKeyword
        ? `this: ${typeText(view, type, node)}`
        : typeText(view, type, node),
    valueName: undefined,
    documentation:
      symbol === undefined
        ? ''
        : writtenDocumentation(view, symbol) ||
          documentationText(view.checker.getDocumentationCommentOfSymbol(symbol)),
    tags: [],
    span: spanOf(node, sourceFile),
    property: false,
    owner: undefined,
    located: undefined,
    symbol: undefined,
    declarations: [],
  };
}

export interface QuickSymbol {
  readonly node: Node;
  readonly sourceFile: SourceFile;
  readonly located: Symbol | undefined;
  readonly symbol: Symbol | undefined;
  readonly declarations: readonly Declaration[];
  readonly span: TypeshadeTextSpan;
}

export function quickSymbolAt(
  view: ProgramView,
  sourceFile: SourceFile,
  offset: number,
): QuickSymbol | undefined {
  const node = nodeForQuickInfo(getTouchingPropertyName(sourceFile, offset));
  if (node.kind === SyntaxKind.SourceFile) return undefined;
  const span = spanOf(node, sourceFile);
  if (node.kind === SyntaxKind.ThisKeyword) {
    return { node, sourceFile, located: undefined, symbol: undefined, declarations: [], span };
  }
  const contextual = contextualPropertiesOf(view, node);
  const located = contextual?.length === 1 ? undefined : symbolAtToken(view, node);
  const found = located ?? contextual?.[0];
  const symbol = found === undefined || view.checker.isUnknownSymbol(found) ? undefined : found;
  const declarations =
    symbol === undefined ? [] : symbol.declarations.flatMap((h) => h.resolve(view.project) ?? []);
  return { node, sourceFile, located, symbol, declarations, span };
}

export function quickInfoOf(
  view: ProgramView,
  found: QuickSymbol,
  called?: CalledLine,
): QuickInfo | undefined {
  const { node, sourceFile, located, symbol, declarations } = found;
  if (node.kind === SyntaxKind.ThisKeyword) return typeOnlyInfo(view, node, sourceFile);
  if (symbol === undefined) {
    return isIdentifier(node) || isPrivateIdentifier(node)
      ? typeOnlyInfo(view, node, sourceFile)
      : undefined;
  }
  const subject = subjectOf(view, node, symbol, declarations, called);
  const line = displayLine(view, subject);
  if (line === undefined) return typeOnlyInfo(view, node, sourceFile);
  const signatureOwner = line.signature?.declaration?.resolve(view.project);
  return {
    display: line.text,
    valueName: line.valueName,
    documentation: documentationOf(view, subject, signatureOwner, declarations),
    tags: line.word === '(parameter)' ? [] : tagsOf(view, subject, signatureOwner),
    span: found.span,
    property: line.word === '(property)',
    owner: OWNED_WORDS.includes(line.word) ? ownerOf(view, subject) : undefined,
    located,
    symbol,
    declarations,
  };
}

export function quickInfoAt(
  view: ProgramView,
  sourceFile: SourceFile,
  offset: number,
): QuickInfo | undefined {
  const found = quickSymbolAt(view, sourceFile, offset);
  return found === undefined ? undefined : quickInfoOf(view, found);
}
