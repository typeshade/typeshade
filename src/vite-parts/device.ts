import type { Node } from '../vite-load-form/uses.js';

const RUNTIME_SPECIFIER = /^typeshade(?:\/(?:runtime(?:\/internal)?|algorithms|random))?$/;
const DEFERRED_RUNTIME =
  /\bimport\(\s*["'`]typeshade(?:\/(?:runtime(?:\/internal)?|algorithms|random))?["'`]/;

export interface ProgramContext {
  parse(code: string): unknown;
}

const sourceOf = (node: Node): string | undefined => {
  const value = (node['source'] as Node | null | undefined)?.['value'];
  return typeof value === 'string' ? value : undefined;
};

const nameOf = (node: unknown): string | undefined =>
  (node as Node | null | undefined)?.['name'] as string | undefined;

export interface RuntimeImports {
  readonly runtime: boolean;
  readonly passedOn: readonly string[];
}

export function runtimeImports(context: ProgramContext, code: string): RuntimeImports {
  const none = { runtime: false, passedOn: [] };
  if (!code.includes('typeshade')) return none;
  let body: readonly Node[];
  try {
    body = (context.parse(code) as Node)['body'] as readonly Node[];
  } catch {
    return none;
  }
  const bindings = new Map<string, string>();
  let runtime = DEFERRED_RUNTIME.test(code);
  for (const node of body) {
    if (node.type !== 'ImportDeclaration') continue;
    const source = sourceOf(node)!;
    runtime ||= RUNTIME_SPECIFIER.test(source);
    for (const specifier of node['specifiers'] as readonly Node[])
      bindings.set(nameOf(specifier['local'])!, source);
  }
  const passedOn: string[] = [];
  const passes = (source: string | undefined): void => {
    if (source !== undefined) passedOn.push(source);
  };
  for (const node of body) {
    if (node.type === 'ExportAllDeclaration') passes(sourceOf(node));
    else if (node.type === 'ExportDefaultDeclaration')
      passes(bindings.get(nameOf(node['declaration']) ?? ''));
    else if (node.type === 'ExportNamedDeclaration') {
      const from = sourceOf(node);
      passes(from);
      if (from === undefined)
        for (const specifier of node['specifiers'] as readonly Node[])
          passes(bindings.get(nameOf(specifier['local']) ?? ''));
    }
  }
  return { runtime, passedOn };
}
