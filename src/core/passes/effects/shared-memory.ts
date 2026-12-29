import type { Expr, FuncDecl, ModuleDecl, ShaderType } from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { placeRoot } from '../kernel-lower-ir/walk.js';

export interface MemoryName {
  readonly name: string;
  readonly memory: string;
  readonly isBinding: boolean;
}

const SAMPLED = '<sampled>';

export const memoryOf = (t: ShaderType): string | undefined => {
  if (t.kind === 'storage-texture') return `<${t.dim} ${t.format}>`;
  if (t.kind === 'texture' || t.kind === 'depth-texture') return SAMPLED;
  return t.kind === 'collection' ? `<${JSON.stringify([t.key, t.value])}>` : undefined;
};

const isTexture = (memory: string): boolean => !memory.startsWith('<[');

const isOneKind = (a: string, b: string): boolean =>
  a === b || ((a === SAMPLED || b === SAMPLED) && isTexture(a) && isTexture(b));

export const mayBeOne = (a: MemoryName, b: MemoryName): boolean =>
  isOneKind(a.memory, b.memory) && (a.name === b.name || !(a.isBinding && b.isBinding));

const once = (names: readonly MemoryName[]): MemoryName[] => [
  ...new Map(names.map((n) => [[n.name, n.memory, n.isBinding].join(), n])).values(),
];

export function memoryNamesIn(f: FuncDecl, isOwn: (name: string) => boolean): MemoryName[] {
  const names: MemoryName[] = [];
  const read = (e: Expr): void => {
    const memory = memoryOf(e.type);
    if (memory === undefined) return;
    const root = placeRoot(e);
    if ('name' in root && isOwn(root.name))
      names.push({ name: root.name, memory, isBinding: false });
  };
  for (const s of f.body) eachStmtExpr(s, (e) => eachExpr(e, read));
  return once(names);
}

export function memoryNames(
  bindings: ModuleDecl['bindings'],
  inFunctions: readonly (readonly MemoryName[])[],
): MemoryName[] {
  const named = bindings.flatMap(({ name, type }) => {
    const memory = memoryOf(type);
    return memory === undefined ? [] : [{ name, memory, isBinding: true }];
  });
  return once([...named, ...inFunctions.flat()]);
}

export function addOtherNames(written: Set<string>, names: readonly MemoryName[]): Set<string> {
  const stored = names.filter((n) => written.has(n.name));
  for (const memory of written)
    if (memory.startsWith('<')) stored.push({ name: memory, memory, isBinding: false });
  for (const n of names) if (stored.some((w) => mayBeOne(n, w))) written.add(n.name);
  return written;
}
