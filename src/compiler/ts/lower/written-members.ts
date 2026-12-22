import type {
  ClassDeclaration,
  ClassElement,
  ClassLikeDeclaration,
  InterfaceDeclaration,
  Node,
  NodeArray,
  PropertyDeclaration,
  TypeAliasDeclaration,
  TypeElement,
  TypeLiteralNode,
  TypeNode,
} from 'typescript/ast';
import {
  isBlock,
  isClassDeclaration,
  isConstructorDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
  isSourceFile,
  isStringLiteral,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
} from 'typescript/ast/is';
import { heritageTarget } from '../syntax/heritage-target.js';
import {
  shapeOfType,
  shapeOfValue,
  writtenTypeNode,
  type TypeArguments,
  type WrittenShape,
} from './written-shape.js';

export type NamedType = ClassDeclaration | InterfaceDeclaration | TypeAliasDeclaration;

export function declaredNamed(name: string, at: Node): NamedType | undefined {
  for (let n: Node | undefined = at; n !== undefined; n = n.parent) {
    if (!isBlock(n) && !isSourceFile(n) && !isModuleBlock(n)) continue;
    for (const s of n.statements) {
      if (
        (isClassDeclaration(s) || isInterfaceDeclaration(s) || isTypeAliasDeclaration(s)) &&
        s.name?.text === name
      ) {
        return s;
      }
    }
  }
  return undefined;
}

type Holder = ClassLikeDeclaration | InterfaceDeclaration | TypeLiteralNode;

const named = (n: Node & { readonly name?: Node }, name: string): boolean =>
  n.name !== undefined && (isIdentifier(n.name) || isStringLiteral(n.name)) && n.name.text === name;

const fieldsRead = new Map<PropertyDeclaration, WrittenShape | undefined>();

function shapeOfField(field: PropertyDeclaration): WrittenShape | undefined {
  if (fieldsRead.has(field)) return fieldsRead.get(field);
  const outermost = fieldsRead.size === 0;
  fieldsRead.set(field, undefined);
  try {
    const shape = shapeOfValue(field.initializer);
    fieldsRead.set(field, shape);
    return shape;
  } finally {
    if (outermost) fieldsRead.clear();
  }
}

function memberNamed(
  holder: Holder,
  name: string,
  args: TypeArguments,
): { readonly shape: WrittenShape | undefined } | undefined {
  for (const m of holder.members as NodeArray<ClassElement | TypeElement>) {
    if (isConstructorDeclaration(m)) {
      const p = m.parameters.find(
        (q) => (q.getModifiers()?.length ?? 0) > 0 && isIdentifier(q.name) && q.name.text === name,
      );
      if (p !== undefined) return { shape: shapeOfType(writtenTypeNode(p), args) };
      continue;
    }
    if (!named(m, name)) continue;
    if (isPropertySignatureDeclaration(m)) return { shape: shapeOfType(writtenTypeNode(m), args) };
    if (isPropertyDeclaration(m)) {
      return {
        shape: writtenTypeNode(m) === undefined ? shapeOfField(m) : shapeOfType(m.type, args),
      };
    }
    if (isSetAccessorDeclaration(m)) {
      const p = m.parameters[0];
      return { shape: p === undefined ? undefined : shapeOfType(writtenTypeNode(p), args) };
    }
  }
  return undefined;
}

export function structShape(
  name: string,
  holder: Holder,
  args: TypeArguments,
  depth: number,
): WrittenShape | undefined {
  if (depth > 16) return undefined;
  const member = (wanted: string): WrittenShape | undefined => {
    const own = memberNamed(holder, wanted, args);
    if (own !== undefined) return own.shape;
    if (isTypeLiteralNode(holder)) return undefined;
    for (const clause of holder.heritageClauses ?? []) {
      for (const base of clause.types) {
        const target = heritageTarget(base);
        if (!isIdentifier(target)) continue;
        const d = declaredNamed(target.text, holder);
        if (d === undefined || isTypeAliasDeclaration(d)) continue;
        const passed = new Map<string, TypeNode>();
        d.typeParameters?.forEach((p, i) => {
          const given = base.typeArguments?.[i];
          if (given !== undefined) passed.set(p.name.text, given);
        });
        const s = structShape(name, d, passed, depth + 1);
        const found = s?.kind === 'struct' ? s.member(wanted) : undefined;
        if (found !== undefined) return found;
      }
    }
    return undefined;
  };
  const given = [...args].map(([parameter, type]) => `${parameter}=${type.getText()}`);
  return { kind: 'struct', name, key: `${String(holder.pos)}<${given.join()}>`, member };
}
