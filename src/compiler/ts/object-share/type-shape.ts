import type { Node, TypeNode } from 'typescript/ast';
import {
  findAncestor,
  isBlock,
  isClassDeclaration,
  isEnumDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isIntersectionTypeNode,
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
import { nodeRunTable } from '../source-file/run-state.js';
import type { SourceType } from '../source-types/element-type.js';

export interface TypeShape {
  readonly classes: readonly ClassDeclaration[];
  readonly fieldsOf: readonly (ClassDeclaration | InterfaceDeclaration | TypeLiteralNode)[];
  readonly isKnown: boolean;
  readonly isVector?: boolean;
}

export const UNKNOWN: TypeShape = { classes: [], fieldsOf: [], isKnown: false };
const NO_CLASS: TypeShape = { classes: [], fieldsOf: [], isKnown: true };
export const VECTOR: TypeShape = { ...NO_CLASS, isVector: true };
export const VECTOR_TYPE = /^vec[234]([fiuhb]|f64)?$/;

export const eitherShape = (shapes: readonly TypeShape[]): TypeShape => ({
  classes: [...new Set(shapes.flatMap((s) => s.classes))],
  fieldsOf: [...new Set(shapes.flatMap((s) => s.fieldsOf))],
  isKnown: shapes.every((s) => s.isKnown),
  isVector: shapes.length > 0 && shapes.every((s) => s.isVector === true),
});

const SHAPES = nodeRunTable<TypeNode, TypeShape>();

function shapeOfBound(constraint: TypeNode | undefined): TypeShape {
  const shape = shapeOf(constraint);
  return shape.fieldsOf.length === 0 ? shape : UNKNOWN;
}

function shapeInScope(name: string, at: Node): TypeShape | undefined {
  for (let n: Node | undefined = at; n !== undefined; n = n.parent) {
    const parameters = (n as { typeParameters?: Iterable<Node> }).typeParameters ?? [];
    for (const p of parameters)
      if (isTypeParameterDeclaration(p) && p.name.text === name) return shapeOfBound(p.constraint);
    if (!isSourceFile(n) && !isModuleBlock(n) && !isBlock(n)) continue;
    for (const st of n.statements)
      if (isTypeAliasDeclaration(st) && st.name.text === name) return shapeOf(st.type);
  }
  return undefined;
}

function shapeOfName(name: string, at: Node): TypeShape {
  const inScope = shapeInScope(name, at);
  if (inScope !== undefined) return inScope;
  const sourceFile = at.getSourceFile();
  const owner = ownerNamed(name, sourceFile);
  if (owner !== undefined)
    return isClassDeclaration(owner)
      ? { classes: [owner, ...extending(owner)], fieldsOf: [owner], isKnown: true }
      : { classes: [], fieldsOf: [owner], isKnown: true };
  if (mayBeDeclared(name, sourceFile)) return UNKNOWN;
  return VECTOR_TYPE.test(name) ? VECTOR : NO_CLASS;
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

export function shapeOf(type: SourceType | undefined): TypeShape {
  if (type === undefined) return UNKNOWN;
  if (type.kind === 'named') return shapeOfName(type.name.text, type.name);
  const known = SHAPES.get(type);
  if (known !== undefined) return known;
  SHAPES.set(type, UNKNOWN);
  const shape = shapeOfNode(type);
  SHAPES.set(type, shape);
  return shape;
}

function shapeOfNode(type: TypeNode): TypeShape {
  if (isParenthesizedTypeNode(type)) return shapeOf(type.type);
  if (isUnionTypeNode(type) || isIntersectionTypeNode(type))
    return eitherShape([...type.types].map(shapeOf));
  if (isTypeLiteralNode(type)) return { classes: [], fieldsOf: [type], isKnown: true };
  if (!isTypeReferenceNode(type)) return isThisType(type) ? UNKNOWN : NO_CLASS;
  return isIdentifier(type.typeName) ? shapeOfName(type.typeName.text, type) : UNKNOWN;
}

const isThisType = (type: TypeNode): boolean =>
  findAncestor(type, isClassDeclaration) !== undefined && type.getText() === 'this';
