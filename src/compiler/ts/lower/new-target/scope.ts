import { ts } from '../../api/index.js';
import { namespaceMember } from '../../namespaces.js';
import { declarationOf } from '../closures.js';

export function unparen(e: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(e) ? unparen(e.expression) : e;
}

export function namePath(e: ts.Expression): ts.Identifier[] | undefined {
  if (ts.isIdentifier(e)) return [e];
  if (!ts.isPropertyAccessExpression(e) || !ts.isIdentifier(e.name)) return undefined;
  const head = namePath(unparen(e.expression));
  return head === undefined ? undefined : [...head, e.name];
}

const within = (outer: ts.Node, inner: ts.Node): boolean =>
  inner.pos >= outer.pos && inner.end <= outer.end;

export function scopedDeclaration(id: ts.Identifier): ts.Node | undefined {
  const found = declarationOf(id);
  for (let at: ts.Node | undefined = id.parent; at !== undefined; at = at.parent) {
    if (!ts.isModuleDeclaration(at)) continue;
    if (found !== undefined && within(at, found)) return found;
    const hit = namespaceMember(at, id.text, id);
    if (hit !== undefined) return hit;
  }
  return found;
}

export function typeNamed(
  at: ts.Node,
  name: string,
): ts.InterfaceDeclaration | ts.TypeAliasDeclaration | 'type parameter' | undefined {
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    const params = (n as { typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> })
      .typeParameters;
    if (params?.some((p) => p.name.text === name)) return 'type parameter';
    if (ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isBlock(n)) {
      for (const st of n.statements) {
        if (
          (ts.isInterfaceDeclaration(st) || ts.isTypeAliasDeclaration(st)) &&
          st.name.text === name
        ) {
          return st;
        }
      }
    }
  }
  return undefined;
}
