import type { Node, SourceFile } from 'typescript/ast';
import { markRefused } from '../../semantic/refused-nodes.js';
import { fileRunTable } from '../../source-file/run-state.js';

interface Names {
  has(name: string): boolean;
}

interface Named {
  readonly name: string;
}

export function takenNames(
  tables: readonly Names[],
  declared: readonly (readonly Named[])[],
): (name: string) => boolean {
  const written = new Set(declared.flat().map((d) => d.name));
  return (name) => written.has(name) || tables.some((t) => t.has(name));
}

export function freeName(base: string, isTaken: (name: string) => boolean): string {
  let name = base;
  for (let n = 1; isTaken(name); n++) name = `${base}_${String(n)}`;
  return name;
}

export function copyName(
  template: string,
  parts: readonly string[],
  copies: readonly Names[],
  isTaken: (name: string) => boolean,
): string {
  const base = parts.join('_');
  return base === template && !copies.some((t) => t.has(base)) ? base : freeName(base, isTaken);
}

export const sharedNameSentence = (emitted: string, local: string): string =>
  `"${emitted}" is both a function of this module and the emitted name of the local "${local}"; ` +
  `rename one of them.`;

export function markDeclared(
  emitted: string,
  generics: ReadonlyMap<string, { readonly node: Node }>,
  declared: readonly { readonly stub: Named; readonly node?: Node | undefined }[],
  sourceFile: SourceFile,
): void {
  const node = generics.get(emitted)?.node ?? declared.find((d) => d.stub.name === emitted)?.node;
  if (node !== undefined) markRefused(sourceFile, node);
}

const buildersOf = fileRunTable<Map<string, string>>();

interface FreeNames {
  readonly freshName: (base: string) => string;
  readonly builtName: (key: string, base: string) => string;
}

export function freeNames(sourceFile: SourceFile, isTaken: (name: string) => boolean): FreeNames {
  const builders = buildersOf.get(sourceFile) ?? new Map<string, string>();
  buildersOf.set(sourceFile, builders);
  const isFree = (key: string, name: string): boolean =>
    !isTaken(name) && (builders.get(name) ?? key) === key;
  return {
    freshName: (base) => freeName(base, isTaken),
    builtName: (key, base) => {
      const had = [...builders].find(([name, by]) => by === key && isFree(key, name));
      const name = had?.[0] ?? freeName(base, (n) => !isFree(key, n));
      builders.set(name, key);
      return name;
    },
  };
}
