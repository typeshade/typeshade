import type { Node, SourceFile } from 'typescript/ast';
import { markRefused } from '../../semantic/refused-nodes.js';
import { fileRunTable } from '../../source-file/run-state.js';
import { isMadeFunction, type FunctionArgument } from '../../function-values/made-function.js';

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
  another: () => string,
): string {
  const base = parts.join('_');
  return base === template && !copies.some((t) => t.has(base)) ? base : another();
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

const keysOfNames = fileRunTable<Map<string, string>>();

type IsTaken = (name: string) => boolean;

interface FreeNames {
  readonly builtName: (key: string, base: string, isBarred?: IsTaken) => string;
  readonly copiedName: (key: string, parts: readonly string[]) => string;
  readonly liftedName: (owner: Named, node: FunctionArgument, hint: string) => string;
  readonly localName: (owner: string, decl: Node, base: string) => string;
}

export function freeNames(sourceFile: SourceFile, isTaken: (name: string) => boolean): FreeNames {
  const keyOf = keysOfNames.get(sourceFile) ?? new Map<string, string>();
  keysOfNames.set(sourceFile, keyOf);
  const isFree = (key: string, name: string): boolean =>
    (keyOf.get(name) ?? key) === key && !isTaken(name);
  const builtName = (key: string, base: string, isBarred: IsTaken = () => false): string => {
    const isOpen = (name: string): boolean => isFree(key, name) && !isBarred(name);
    const earlier = [...keyOf.keys()].find(isOpen);
    const name = earlier ?? freeName(base, (n) => !isOpen(n));
    keyOf.set(name, key);
    return name;
  };
  return {
    builtName,
    copiedName: (key, parts) => {
      const base = parts.filter((part) => part !== '').join('_');
      return builtName(JSON.stringify(['copy', base, key]), base);
    },
    liftedName: (owner, node, hint) => {
      const [site, form] = isMadeFunction(node)
        ? [node.site, node.parameters.length]
        : [node, 'written'];
      const key = ['lift', owner.name, site.pos, site.end, form, hint];
      return builtName(JSON.stringify(key), `${owner.name}_${hint}`);
    },
    localName: (owner, decl, base) =>
      builtName(JSON.stringify(['local', owner, decl.pos, decl.end]), base),
  };
}
