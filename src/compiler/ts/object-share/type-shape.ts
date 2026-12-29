import type { Node, TypeNode } from 'typescript/ast';
import {
  findAncestor,
  isBlock,
  isClassDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isModuleBlock,
  isParenthesizedTypeNode,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import type { ClassDeclaration, InterfaceDeclaration, TypeLiteralNode } from 'typescript/ast';
import { extending, ownerNamed } from '../object-reference/class-lines.js';
import type { SourceType } from '../source-types/element-type.js';

export interface TypeShape {
  readonly classes: readonly ClassDeclaration[];
  readonly fieldsOf: readonly (ClassDeclaration | InterfaceDeclaration | TypeLiteralNode)[];
  readonly isKnown: boolean;
}

export const UNKNOWN: TypeShape = { classes: [], fieldsOf: [], isKnown: false };
const NO_CLASS: TypeShape = { classes: [], fieldsOf: [], isKnown: true };

export const eitherShape = (shapes: readonly TypeShape[]): TypeShape => ({
  classes: shapes.flatMap((s) => s.classes),
  fieldsOf: shapes.flatMap((s) => s.fieldsOf),
  isKnown: shapes.every((s) => s.isKnown),
});

function meaningOf(name: string, at: Node): TypeNode | 'constraint missing' | undefined {
  for (let n: Node | undefined = at; n !== undefined; n = n.parent) {
    const parameters = (n as { typeParameters?: Iterable<Node> }).typeParameters ?? [];
    for (const p of parameters)
      if (isTypeParameterDeclaration(p) && p.name.text === name)
        return p.constraint ?? 'constraint missing';
    if (!isSourceFile(n) && !isModuleBlock(n) && !isBlock(n)) continue;
    for (const st of n.statements)
      if (isTypeAliasDeclaration(st) && st.name.text === name) return st.type;
  }
  return undefined;
}

function shapeOfName(name: string, at: Node, seen: ReadonlySet<string>): TypeShape {
  if (seen.has(name)) return UNKNOWN;
  const meaning = meaningOf(name, at);
  if (meaning === 'constraint missing') return UNKNOWN;
  if (meaning !== undefined) return shapeOf(meaning, new Set([...seen, name]));
  const sourceFile = at.getSourceFile();
  const owner = ownerNamed(name, sourceFile);
  if (owner !== undefined)
    return isClassDeclaration(owner)
      ? { classes: [owner, ...extending(owner)], fieldsOf: [owner], isKnown: true }
      : { classes: [], fieldsOf: [owner], isKnown: true };
  return mayBeDeclared(name, sourceFile) ? UNKNOWN : NO_CLASS;
}

function mayBeDeclared(name: string, sourceFile: Node): boolean {
  let found = false;
  const look = (n: Node): void => {
    if (
      isImportDeclaration(n) ||
      ((isClassDeclaration(n) || isInterfaceDeclaration(n) || isEnumDeclaration(n)) &&
        n.name?.text === name)
    )
      found = true;
    if (!found) n.forEachChild(look);
  };
  look(sourceFile);
  return found;
}

export function shapeOf(
  type: SourceType | undefined,
  seen: ReadonlySet<string> = new Set(),
): TypeShape {
  if (type === undefined) return UNKNOWN;
  if (type.kind === 'named') return shapeOfName(type.name.text, type.name, seen);
  if (isParenthesizedTypeNode(type)) return shapeOf(type.type, seen);
  if (isUnionTypeNode(type)) return eitherShape([...type.types].map((t) => shapeOf(t, seen)));
  if (isTypeLiteralNode(type)) return { classes: [], fieldsOf: [type], isKnown: true };
  if (!isTypeReferenceNode(type)) return isThisType(type) ? UNKNOWN : NO_CLASS;
  return isIdentifier(type.typeName) ? shapeOfName(type.typeName.text, type, seen) : UNKNOWN;
}

const isThisType = (type: TypeNode): boolean =>
  findAncestor(type, isClassDeclaration) !== undefined && type.getText() === 'this';
