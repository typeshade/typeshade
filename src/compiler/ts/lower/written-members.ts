import ts from 'typescript';
import {
  shapeOfType,
  shapeOfValue,
  writtenTypeNode,
  type TypeArguments,
  type WrittenShape,
} from './written-shape.js';

export type NamedType = ts.ClassDeclaration | ts.InterfaceDeclaration | ts.TypeAliasDeclaration;

export function declaredNamed(name: string, at: ts.Node): NamedType | undefined {
  for (let n: ts.Node | undefined = at; n !== undefined; n = n.parent) {
    if (!ts.isBlock(n) && !ts.isSourceFile(n) && !ts.isModuleBlock(n)) continue;
    for (const s of n.statements) {
      if (
        (ts.isClassDeclaration(s) ||
          ts.isInterfaceDeclaration(s) ||
          ts.isTypeAliasDeclaration(s)) &&
        s.name?.text === name
      ) {
        return s;
      }
    }
  }
  return undefined;
}

type Holder = ts.ClassLikeDeclaration | ts.InterfaceDeclaration | ts.TypeLiteralNode;

const named = (n: ts.Node & { readonly name?: ts.Node }, name: string): boolean =>
  n.name !== undefined &&
  (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name)) &&
  n.name.text === name;

function memberNamed(
  holder: Holder,
  name: string,
  args: TypeArguments,
): { readonly shape: WrittenShape | undefined } | undefined {
  for (const m of holder.members as ts.NodeArray<ts.ClassElement | ts.TypeElement>) {
    if (ts.isConstructorDeclaration(m)) {
      const p = m.parameters.find(
        (q) => ts.getModifiers(q) !== undefined && ts.isIdentifier(q.name) && q.name.text === name,
      );
      if (p !== undefined) return { shape: shapeOfType(writtenTypeNode(p), args) };
      continue;
    }
    if (!named(m, name)) continue;
    if (ts.isPropertySignature(m)) return { shape: shapeOfType(writtenTypeNode(m), args) };
    if (ts.isPropertyDeclaration(m)) {
      return {
        shape:
          writtenTypeNode(m) === undefined
            ? shapeOfValue(m.initializer)
            : shapeOfType(m.type, args),
      };
    }
    if (ts.isSetAccessorDeclaration(m)) {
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
    if (ts.isTypeLiteralNode(holder)) return undefined;
    for (const clause of holder.heritageClauses ?? []) {
      for (const base of clause.types) {
        if (!ts.isIdentifier(base.expression)) continue;
        const d = declaredNamed(base.expression.text, holder);
        if (d === undefined || ts.isTypeAliasDeclaration(d)) continue;
        const passed = new Map<string, ts.TypeNode>();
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
