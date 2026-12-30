// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { moduleDeclaredNames } from '../ir/declared-names.js';
import { stageOf } from '../ir/index.js';
import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { freshSpelling } from './variable-names.js';
import { collectLocals } from './opt/expr-utils.js';

function structNamesOf(type: ShaderType, out: Set<string>): void {
  if (type.kind === 'struct') out.add(type.name);
  else if (type.kind === 'array') structNamesOf(type.elem, out);
}

export function entryFieldNames(m: ModuleDecl, f: FuncDecl): string[] {
  if (stageOf(f) === undefined) return [];
  const reached = new Set<string>();
  for (const p of f.params) structNamesOf(p.type, reached);
  structNamesOf(f.ret, reached);
  return m.structs.filter((s) => reached.has(s.name)).flatMap((s) => s.fields.map((x) => x.name));
}

export function looseFieldNames(m: ModuleDecl): string[] {
  const loose = new Set(
    m.bindings.flatMap((b) =>
      b.glsl === 'loose' && b.type.kind === 'struct' ? [b.type.name] : [],
    ),
  );
  return m.structs.filter((s) => loose.has(s.name)).flatMap((s) => s.fields.map((x) => x.name));
}

const moduleScopes = new WeakMap<ModuleDecl, ReadonlySet<string>>();

export function namesAtModuleScope(m: ModuleDecl): ReadonlySet<string> {
  let names = moduleScopes.get(m);
  if (names === undefined) {
    names = new Set([...moduleDeclaredNames(m), ...looseFieldNames(m)]);
    moduleScopes.set(m, names);
  }
  return names;
}

export function namesVisibleIn(m: ModuleDecl, f: FuncDecl): Set<string> {
  const names = new Set(namesAtModuleScope(m));
  for (const p of f.params) names.add(p.name);
  for (const field of entryFieldNames(m, f)) names.add(field);
  collectLocals(f.body, names);
  return names;
}

export function namesInModule(m: ModuleDecl): Set<string> {
  const names = new Set(namesAtModuleScope(m));
  for (const f of m.funcs) for (const name of namesVisibleIn(m, f)) names.add(name);
  return names;
}

export function ownNames(
  taken: Iterable<string>,
  bad: (name: string) => boolean = () => false,
): (wanted: string) => string {
  const used = new Set(taken);
  return (wanted) => {
    const name =
      used.has(wanted) || bad(wanted) ? freshSpelling(wanted, (c) => used.has(c), bad) : wanted;
    used.add(name);
    return name;
  };
}

export function indexPast(prefix: string, names: ReadonlySet<string>): number {
  let next = 0;
  for (const name of names) {
    if (!name.startsWith(prefix)) continue;
    const digits = name.slice(prefix.length);
    if (/^\d+$/.test(digits)) next = Math.max(next, Number(digits) + 1);
  }
  return next;
}

export interface TempCounter {
  n: number;
  readonly taken: ReadonlySet<string>;
}

export function tempCounter(
  prefixes: readonly string[],
  seededFrom: ReadonlySet<string>,
  taken: ReadonlySet<string>,
): TempCounter {
  return { n: Math.max(...prefixes.map((prefix) => indexPast(prefix, seededFrom))), taken };
}

export function freshTemp(prefix: string, counter: TempCounter): string {
  let name = `${prefix}${counter.n++}`;
  while (counter.taken.has(name)) name = `${prefix}${counter.n++}`;
  return name;
}

export interface IndexCounter {
  n: number;
  readonly used?: ReadonlySet<number>;
}

export function familyIndices(family: RegExp, names: Iterable<string>): Set<number> {
  const found = new Set<number>();
  for (const name of names) {
    const hit = family.exec(name);
    if (hit !== null) found.add(Number(hit[1]));
  }
  return found;
}

export function nextFamilyIndex(counter: IndexCounter): number {
  while (counter.used?.has(counter.n)) counter.n++;
  return counter.n++;
}
