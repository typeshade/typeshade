import type { Node } from '../vite-load-form/uses.js';

const PACKAGE_NAME = /^typeshade(?:\/|$)/;
const PATH = /^(?:\.{1,2}(?:\/|$)|\/|[A-Za-z]:\/)/;
const DEFERRED = /\bimport\(\s*(["'`])((?:(?!\1)[^$\n])*)\1/g;
const MAY_NAME_IT = /(["'`])((?:typeshade|\.{1,2}|[A-Za-z]:|(?=\/))(?:\/[^"'`\n]*)?)\1/g;

export function pathFrom(importer: string, specifier: string): string | undefined {
  if (!PATH.test(specifier)) return undefined;
  if (!specifier.startsWith('.')) return specifier;
  const parts = importer.split('/').slice(0, -1);
  for (const part of specifier.split('/'))
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  return parts.join('/');
}

export type InPackage = (path: string) => boolean;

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
  readonly firstImport?: number | undefined;
}

export function runtimeImports(
  context: ProgramContext,
  code: string,
  importer: string,
  inPackage: InPackage,
): RuntimeImports {
  const none = { runtime: false, passedOn: [] };
  const namesIt = (specifier: string): boolean => {
    const path = pathFrom(importer, specifier);
    return PACKAGE_NAME.test(specifier) || (path !== undefined && inPackage(`${path}/`));
  };
  if (![...code.matchAll(MAY_NAME_IT)].some((match) => namesIt(match[2]!))) return none;
  let body: readonly Node[];
  try {
    body = (context.parse(code) as Node)['body'] as readonly Node[];
  } catch {
    return none;
  }
  const bindings = new Map<string, string>();
  let runtime = [...code.matchAll(DEFERRED)].some((match) => namesIt(match[2]!));
  let firstImport: number | undefined;
  for (const node of body) {
    if (node.type !== 'ImportDeclaration') continue;
    firstImport ??= node['start'] as number;
    const source = sourceOf(node)!;
    runtime ||= namesIt(source);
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
  return { runtime, passedOn, firstImport };
}
