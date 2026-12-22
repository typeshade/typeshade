import { SyntaxKind } from 'typescript/ast';
import type { Node, TypeAliasDeclaration, TypeNode } from 'typescript/ast';
import {
  isArrayTypeNode,
  isBlock,
  isIdentifier,
  isParenthesizedTypeNode,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { asKind, isTuple, type Value } from './value.js';

type WrittenKind =
  | { readonly scalar: 'i32' | 'u32' | 'bool' }
  | { readonly vector: 'i32' | 'u32'; readonly size: number }
  | { readonly array: WrittenKind | undefined };

const VECTOR = /^vec([234])(?:<([iu])32>|([iu]))$/;

export function vectorKind(text: string): Extract<WrittenKind, { size: number }> | undefined {
  const m = VECTOR.exec(text.replace(/\s/g, ''));
  return m === null
    ? undefined
    : { vector: (m[2] ?? m[3]) === 'i' ? 'i32' : 'u32', size: Number(m[1]) };
}

function aliasNamed(name: string, at: Node): TypeAliasDeclaration | undefined {
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (!isBlock(n) && !isSourceFile(n)) continue;
    for (const st of n.statements) {
      if (isTypeAliasDeclaration(st) && st.name.text === name) return st;
    }
  }
  return undefined;
}

export function writtenKind(type: TypeNode, depth = 0): WrittenKind | undefined {
  if (depth > 16) return undefined;
  if (isParenthesizedTypeNode(type)) return writtenKind(type.type, depth + 1);
  if (isArrayTypeNode(type)) return { array: writtenKind(type.elementType, depth + 1) };
  if (type.kind === SyntaxKind.BooleanKeyword) return { scalar: 'bool' };
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return undefined;
  const name = type.typeName.text;
  const alias = aliasNamed(name, type);
  if (alias !== undefined) {
    return alias.typeParameters === undefined ? writtenKind(alias.type, depth + 1) : undefined;
  }
  if (name === 'i32' || name === 'u32' || name === 'bool') return { scalar: name };
  if (name === 'array') {
    const element = type.typeArguments?.[0];
    return element === undefined ? undefined : { array: writtenKind(element, depth + 1) };
  }
  return vectorKind(type.getText());
}

export function heldAs(kind: WrittenKind | undefined, v: Value): Value {
  if (kind === undefined) return undefined;
  if ('scalar' in kind) return asKind(v, kind.scalar);
  if (!isTuple(v)) return undefined;
  if ('array' in kind) {
    return v.of === 'array'
      ? { of: 'array', parts: v.parts.map((p) => heldAs(kind.array, p)) }
      : undefined;
  }
  return v.of === 'vector' && v.parts.length === kind.size
    ? { of: 'vector', parts: v.parts.map((p) => asKind(p, kind.vector)) }
    : undefined;
}
