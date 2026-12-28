import type { Node, SourceFile, TypeReferenceNode } from 'typescript/ast';
import {
  isClassDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isQualifiedName,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { own } from '../../compiler/ts/own-row.js';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { isModule } from '../../compiler/ts/type-map/builtin-declarations.js';
import { hiddenLibraryTypes } from '../../compiler/ts/type-map/hiding-declarations.js';
import { LIBRARY_SCOPE } from '../../compiler/ts/type-map/library-scope.js';
import type { Insertion } from '../projection.js';

const VECTOR_NAME = /^vec[234]$/;
const SUFFIX_OF_ELEMENT: Readonly<Record<string, string>> = {
  f32: '',
  i32: 'i',
  u32: 'u',
  f64: 'f64',
};

interface VectorArguments {
  readonly node: TypeReferenceNode;
  readonly name: string;
  readonly suffix: string;
  readonly scoped: boolean;
}

function genericDeclarations(syntax: SourceFile): string[] {
  return (isModule(syntax) ? syntax.statements : []).flatMap((s) =>
    (isClassDeclaration(s) || isInterfaceDeclaration(s) || isTypeAliasDeclaration(s)) &&
    s.name !== undefined &&
    (s.typeParameters?.length ?? 0) > 0
      ? [s.name.text]
      : [],
  );
}

function vectorArgumentsOf(node: Node, hidden: ReadonlySet<string>): VectorArguments | undefined {
  if (!isTypeReferenceNode(node) || node.typeArguments?.length !== 1) return undefined;
  const written = node.typeName;
  const scoped =
    isQualifiedName(written) && isIdentifier(written.left) && written.left.text === LIBRARY_SCOPE;
  const name = scoped ? written.right : written;
  if (!isIdentifier(name) || !VECTOR_NAME.test(name.text)) return undefined;
  if (!scoped && hidden.has(name.text)) return undefined;
  const argument = node.typeArguments[0]!;
  const element =
    isTypeReferenceNode(argument) &&
    isIdentifier(argument.typeName) &&
    argument.typeArguments === undefined
      ? argument.typeName.text
      : undefined;
  if (element === undefined || hidden.has(element)) return undefined;
  const suffix = own(SUFFIX_OF_ELEMENT, element);
  if (suffix === undefined) return undefined;
  return { node, name: name.text, suffix, scoped };
}

function vectorArguments(syntax: SourceFile, hidden: ReadonlySet<string>): VectorArguments[] {
  const out: VectorArguments[] = [];
  const visit = (node: Node): void => {
    const found = vectorArgumentsOf(node, hidden);
    if (found !== undefined) out.push(found);
    node.forEachChild(visit);
  };
  visit(syntax);
  return out;
}

export function hiddenShortNameInsertions(syntax: SourceFile): Insertion[] {
  const hidden = hiddenLibraryTypes(syntax);
  if (hidden.size === 0) return [];
  return vectorArguments(syntax, hidden).flatMap(({ node, name, suffix, scoped }) =>
    !scoped && hidden.has(`${name}${suffix}`)
      ? [{ at: node.getStart(syntax), text: `${LIBRARY_SCOPE}.`, leads: true }]
      : [],
  );
}

export function vectorTypeArgumentsAsShortNames(text: string): string {
  if (!/\bvec[234]\s*</.test(text)) return text;
  const syntax = parseSourceFile('a.ts', text);
  const hidden = new Set([...hiddenLibraryTypes(syntax), ...genericDeclarations(syntax)]);
  let out = text;
  for (const { node, suffix } of vectorArguments(syntax, hidden)) {
    const from = node.typeName.end;
    const blank = ' '.repeat(node.end - from - suffix.length);
    out = out.slice(0, from) + suffix + blank + out.slice(node.end);
  }
  return out;
}
