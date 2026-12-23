import type { Node } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isAsyncOrGenerator } from '../../semantic/async-generator.js';
import type { DeclaredFunction } from '../declared-function.js';
import type { NamespaceFunction } from './namespace-functions.js';

const isAmbient = (node: DeclaredFunction): boolean =>
  node.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false;

export function signaturesOfOneFunction(
  decls: readonly Pick<NamespaceFunction, 'node' | 'name'>[],
): ReadonlySet<DeclaredFunction> {
  const blocks = new Map<Node, Map<string, DeclaredFunction[]>>();
  for (const { node, name } of decls) {
    if (name === undefined) continue;
    const functions = blocks.get(node.parent) ?? new Map<string, DeclaredFunction[]>();
    blocks.set(node.parent, functions);
    functions.set(name, [...(functions.get(name) ?? []), node]);
  }
  const out = new Set<DeclaredFunction>();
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

export function withoutSignatures(
  decls: readonly NamespaceFunction[],
): readonly NamespaceFunction[] {
  const signatures = signaturesOfOneFunction(decls);
  return decls.filter(({ node }) => !signatures.has(node));
}
