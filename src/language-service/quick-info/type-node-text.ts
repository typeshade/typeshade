import { LanguageVariant, SyntaxKind, type Node } from 'typescript/ast';
import {
  isArrayTypeNode,
  isIdentifier,
  isIntersectionTypeNode,
  isTemplateLiteralTypeNode,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { createScanner } from 'typescript/ast/scanner';
import { spellShaderType } from '../hover/spell-type.js';
import { doubleQuoted } from './printed-text.js';

export type BoundTypes = ReadonlyMap<string, string>;

const VECTOR = /^vec([234])(f?)$/;
const MATRIX = /^mat([234])x([234])(f?)$/;
const ELEMENTS = ['f32', 'i32', 'u32', 'bool'] as const;

type Element = (typeof ELEMENTS)[number];

const OPENING: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.LessThanToken,
  SyntaxKind.OpenParenToken,
  SyntaxKind.OpenBracketToken,
]);

const CLOSING: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.GreaterThanToken,
  SyntaxKind.CloseParenToken,
  SyntaxKind.CloseBracketToken,
]);

const SHORT_NAME = /^(?:vec[234](?:[iub]|f64)?|mat[234]x[234](?:f64)?|mat[234](?:f64)?)$/;

const ATTACHED: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.CommaToken,
  SyntaxKind.SemicolonToken,
  SyntaxKind.OpenBracketToken,
]);

const SEPARATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.CommaToken,
  SyntaxKind.SemicolonToken,
]);

function respelled(name: string, element: string | undefined): string | undefined {
  const vector = VECTOR.exec(name);
  const matrix = MATRIX.exec(name);
  const elem = element ?? 'f32';
  if (!ELEMENTS.includes(elem as Element)) return undefined;
  if (vector !== null && (element === undefined || vector[2] === '')) {
    return spellShaderType({
      kind: 'vec',
      n: Number(vector[1]) as 2 | 3 | 4,
      elem: elem as Element,
    });
  }
  if (matrix === null || elem !== 'f32') return undefined;
  return spellShaderType({
    kind: 'mat',
    cols: Number(matrix[1]) as 2 | 3 | 4,
    rows: Number(matrix[2]) as 2 | 3 | 4,
    elem: 'f32',
  });
}

interface Edits {
  readonly replaced: Map<number, { readonly end: number; readonly text: string }>;
  readonly dropped: Set<number>;
  readonly separated: Set<number>;
}

function editsOf(root: Node, text: string, bound: BoundTypes): Edits {
  const edits: Edits = { replaced: new Map(), dropped: new Set(), separated: new Set() };
  const sourceFile = root.getSourceFile();
  const replace = (node: Node, by: string): void => {
    edits.replaced.set(node.getStart(sourceFile), { end: node.end, text: by });
  };
  const elementOf = (node: Node): string => {
    if (node.kind === SyntaxKind.NumberKeyword) return 'f32';
    if (node.kind === SyntaxKind.BooleanKeyword) return 'bool';
    const name = text.slice(node.getStart(sourceFile), node.end);
    return bound.get(name) ?? name;
  };
  const visit = (node: Node): void => {
    if (node.kind === SyntaxKind.NumberKeyword) return replace(node, 'f32');
    if (node.kind === SyntaxKind.BooleanKeyword) return replace(node, 'bool');
    if (isTemplateLiteralTypeNode(node)) {
      return replace(node, text.slice(node.getStart(sourceFile), node.end));
    }
    if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) {
      const name = node.typeName.text;
      const args = node.typeArguments ?? [];
      const known = args.length === 0 ? bound.get(name) : undefined;
      if (known !== undefined) return replace(node, known);
      const short =
        args.length > 1
          ? undefined
          : respelled(name, args[0] === undefined ? undefined : elementOf(args[0]));
      if (short !== undefined) return replace(node, short);
    }
    if (isTypeLiteralNode(node)) {
      for (const member of node.members.slice(0, -1)) {
        if (!/[;,]$/.test(text.slice(member.getStart(sourceFile), member.end))) {
          edits.separated.add(member.end);
        }
      }
    }
    if (isUnionTypeNode(node) || isIntersectionTypeNode(node)) {
      const start = node.getStart(sourceFile);
      if (text[start] === '|' || text[start] === '&') edits.dropped.add(start);
    }
    if (isArrayTypeNode(node)) return visit(node.elementType);
    node.forEachChild(visit);
  };
  visit(root);
  return edits;
}

export function spellTypeNode(node: Node, bound: BoundTypes = new Map()): string {
  const sourceFile = node.getSourceFile();
  const { text } = sourceFile;
  const start = node.getStart(sourceFile);
  const { replaced, dropped, separated } = editsOf(node, text, bound);
  const scanner = createScanner(true, LanguageVariant.Standard, text, start, node.end - start);
  const pieces: { kind: SyntaxKind; text: string; spaced: boolean }[] = [];
  let previous = start;
  let skipUntil = start;
  for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) {
    const at = scanner.getTokenStart();
    if (at < skipUntil) continue;
    const spaced = at > previous;
    const replacement = replaced.get(at);
    previous = replacement?.end ?? scanner.getTokenEnd();
    skipUntil = previous;
    if (dropped.has(at)) continue;
    const written = replacement?.text ?? doubleQuoted(scanner.getTokenText());
    pieces.push({ kind, text: written, spaced });
    if (separated.has(previous)) {
      pieces.push({ kind: SyntaxKind.SemicolonToken, text: ';', spaced: false });
    }
  }
  let out = '';
  let last: (typeof pieces)[number] | undefined;
  const opened: boolean[] = [];
  pieces.forEach((piece, i) => {
    const next = pieces[i + 1]?.kind;
    const closes = next === SyntaxKind.CloseBraceToken || (next && CLOSING.has(next));
    if (SEPARATORS.has(piece.kind) && closes) return;
    if (last?.kind === SyntaxKind.OpenBraceToken) opened.push(piece.spaced);
    const spaced = piece.kind === SyntaxKind.CloseBraceToken ? opened.pop() : piece.spaced;
    const space =
      last !== undefined &&
      spaced === true &&
      !OPENING.has(last.kind) &&
      !CLOSING.has(piece.kind) &&
      !(ATTACHED.has(piece.kind) && SHORT_NAME.test(last.text)) &&
      !(last.kind === SyntaxKind.OpenBraceToken && piece.kind === SyntaxKind.CloseBraceToken);
    out += `${space ? ' ' : ''}${piece.text}`;
    last = piece;
  });
  return out;
}
