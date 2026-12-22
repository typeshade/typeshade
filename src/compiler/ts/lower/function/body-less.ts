import ts from 'typescript';
import { isAsyncOrGenerator } from '../../semantic.js';

export interface DeclaredFunction {
  readonly node: ts.FunctionDeclaration;
}

const isAmbient = (node: ts.FunctionDeclaration): boolean =>
  node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword) ?? false;

export function signaturesOfOneFunction(
  decls: readonly DeclaredFunction[],
): ReadonlySet<ts.FunctionDeclaration> {
  const blocks = new Map<ts.Node, Map<string, ts.FunctionDeclaration[]>>();
  for (const { node } of decls) {
    if (node.name === undefined) continue;
    const functions = blocks.get(node.parent) ?? new Map<string, ts.FunctionDeclaration[]>();
    blocks.set(node.parent, functions);
    functions.set(node.name.text, [...(functions.get(node.name.text) ?? []), node]);
  }
  const out = new Set<ts.FunctionDeclaration>();
  for (const nodes of [...blocks.values()].flatMap((functions) => [...functions.values()])) {
    const implemented = nodes.some((n) => n.body !== undefined);
    const bodyless = nodes.filter((n) => n.body === undefined);
    const covered = implemented
      ? bodyless.filter((n) => !isAmbient(n))
      : bodyless.filter((n) => !isAsyncOrGenerator(n)).slice(0, -1);
    for (const n of covered) out.add(n);
  }
  return out;
}
