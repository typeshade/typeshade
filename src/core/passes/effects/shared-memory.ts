import type { Expr, FuncDecl, ModuleDecl, ShaderType } from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { placeRoot } from '../kernel-lower-ir/walk.js';

export interface MemoryKind {
  readonly of: 'storage texture' | 'sampled texture' | 'collection';
  readonly key: string;
}

export type MemoryKinds = ReadonlyMap<string, MemoryKind>;

export interface MemoryName {
  readonly name: string;
  readonly memory: MemoryKind;
  readonly isBinding: boolean;
}

export const memoryOf = (t: ShaderType): MemoryKind | undefined => {
  if (t.kind === 'storage-texture') return { of: 'storage texture', key: `<${t.dim} ${t.format}>` };
  if (t.kind === 'texture' || t.kind === 'depth-texture')
    return { of: 'sampled texture', key: '<sampled>' };
  return t.kind === 'collection'
    ? { of: 'collection', key: `<${JSON.stringify([t.key, t.value])}>` }
    : undefined;
};

const isOneKind = (a: MemoryKind, b: MemoryKind): boolean =>
  a.key === b.key ||
  (a.of === 'sampled texture' && b.of !== 'collection') ||
  (b.of === 'sampled texture' && a.of !== 'collection');

export const mayBeOne = (a: MemoryName, b: MemoryName): boolean =>
  isOneKind(a.memory, b.memory) && (a.name === b.name || !(a.isBinding && b.isBinding));

const once = (names: readonly MemoryName[]): MemoryName[] => [
  ...new Map(names.map((n) => [[n.name, n.memory.key, n.isBinding].join(), n])).values(),
];

export interface MemoryFacts {
  readonly names: readonly MemoryName[];
  readonly kinds: MemoryKinds;
}

export function memoryIn(f: FuncDecl, isOwn: (name: string) => boolean): MemoryFacts {
  const names: MemoryName[] = [];
  const kinds = new Map<string, MemoryKind>();
  const read = (e: Expr): void => {
    const memory = memoryOf(e.type);
    if (memory === undefined) return;
    kinds.set(memory.key, memory);
    const root = placeRoot(e);
    if ('name' in root && isOwn(root.name))
      names.push({ name: root.name, memory, isBinding: false });
  };
  for (const s of f.body) eachStmtExpr(s, (e) => eachExpr(e, read));
  return { names: once(names), kinds };
}

export function memoryOfModule(
  bindings: ModuleDecl['bindings'],
  inFunctions: readonly MemoryFacts[],
): MemoryFacts {
  const named = bindings.flatMap(({ name, type }) => {
    const memory = memoryOf(type);
    return memory === undefined ? [] : [{ name, memory, isBinding: true }];
  });
  const kinds = new Map(named.map(({ memory }) => [memory.key, memory]));
  for (const f of inFunctions) for (const [key, kind] of f.kinds) kinds.set(key, kind);
  return { names: once([...named, ...inFunctions.flatMap((f) => f.names)]), kinds };
}

export function addOtherNames(written: Set<string>, { names, kinds }: MemoryFacts): Set<string> {
  const stored = names.filter((n) => written.has(n.name));
  for (const key of written) {
    const memory = kinds.get(key);
    if (memory !== undefined) stored.push({ name: key, memory, isBinding: false });
  }
  for (const n of names) if (stored.some((w) => mayBeOne(n, w))) written.add(n.name);
  return written;
}
