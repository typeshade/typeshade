import ts from 'typescript';
import { qualifiedParts } from '../../namespaces.js';
import { isAsyncOrGenerator } from '../../semantic.js';

export interface DeclaredFunction {
  readonly node: ts.FunctionDeclaration;
  readonly prefix: string;
}

const isAmbient = (node: ts.FunctionDeclaration): boolean =>
  node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword) ?? false;

export function signaturesOfOneFunction(
  decls: readonly DeclaredFunction[],
): ReadonlySet<ts.FunctionDeclaration> {
  const functions = new Map<string, ts.FunctionDeclaration[]>();
  for (const { node, prefix } of decls) {
    if (node.name === undefined) continue;
    const key = `${prefix}\u0000${qualifiedParts(node).join('.')}`;
    functions.set(key, [...(functions.get(key) ?? []), node]);
  }
  const out = new Set<ts.FunctionDeclaration>();
  for (const nodes of functions.values()) {
    const implemented = nodes.some((n) => n.body !== undefined);
    const bodyless = nodes.filter((n) => n.body === undefined);
    const covered = implemented
      ? bodyless.filter((n) => !isAmbient(n))
      : bodyless.filter((n) => !isAsyncOrGenerator(n)).slice(0, -1);
    for (const n of covered) out.add(n);
  }
  return out;
}
