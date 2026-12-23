import type { Node } from 'typescript/ast';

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

export const sharedNameSentence = (emitted: string, local: string): string =>
  `"${emitted}" is both a function of this module and the emitted name of the local "${local}"; ` +
  `rename one of them.`;

export const nodeNamed = (
  emitted: string,
  declared: readonly { readonly stub: Named; readonly node?: Node | undefined }[],
): Node | undefined => declared.find((d) => d.stub.name === emitted)?.node;
