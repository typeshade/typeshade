// The GLSL global names that an entry's interface declares (#2025). Implements: Rule 3.2, Rule 3.4.
import type { ModuleDecl } from './ir/index.js';
import { freshSpelling } from './passes/variable-names.js';
import { stageOf } from './ir/index.js';
import { ioAttrOf } from './ir/entry-io.js';

export const GLSL_FRAGMENT_OUTPUT = '_ret';
export const GLSL_VERTEX_INPUT_PREFIX = 'a_';

/** Each authored member name that becomes a global `in` or `out` of a vertex or fragment stage,
 *  with the prefixes it takes there. A bare entry parameter and a field of a struct parameter or
 *  result are such names; a builtin and a field of a host-named struct are not. */
function entryInterfaceGlobals(
  m: ModuleDecl,
  hostStructs: ReadonlySet<string>,
): ReadonlyMap<string, ReadonlySet<string>> {
  const structs = new Map(m.structs.map((s) => [s.name, s] as const));
  const out = new Map<string, Set<string>>();
  const add = (name: string, prefix: string): void => {
    const prefixes = out.get(name) ?? new Set<string>();
    prefixes.add(prefix);
    out.set(name, prefixes);
  };
  const addAll = (
    type: { readonly kind: string; readonly name?: string },
    bare: { readonly name: string; readonly builtin?: string } | undefined,
    prefix: string,
  ): void => {
    const decl = type.kind === 'struct' ? structs.get(type.name!) : undefined;
    if (decl === undefined) {
      if (bare !== undefined && ioAttrOf(bare).builtin === undefined) add(bare.name, prefix);
      return;
    }
    if (hostStructs.has(decl.name)) return;
    for (const field of decl.fields)
      if (ioAttrOf(field).builtin === undefined) add(field.name, prefix);
  };
  for (const f of m.funcs) {
    const stage = stageOf(f);
    if (stage !== 'vertex' && stage !== 'fragment') continue;
    const inputPrefix = stage === 'vertex' ? GLSL_VERTEX_INPUT_PREFIX : '';
    for (const p of f.params) addAll(p.type, p, inputPrefix);
    addAll(f.ret, undefined, '');
  }
  return out;
}

/** Gives each such member whose emitted name (with a prefix) is a module-scope name, or the
 *  fragment output, a fresh spelling, in `members` and `taken`. A GLSL stage declares an entry's
 *  interface at global scope beside the module-scope names `moduleScope`. WGSL scopes a parameter
 *  to its entry and a field to its struct, so only the GLSL plan calls this (#2025). */
export function respellEntryInterface(
  m: ModuleDecl,
  hostStructs: ReadonlySet<string>,
  members: Map<string, string>,
  taken: Set<string>,
  unspell: (name: string) => boolean,
  spelled: Readonly<
    Record<
      'consts' | 'vars' | 'bindings' | 'overrides' | 'structs' | 'funcs',
      ReadonlyMap<string, string>
    >
  >,
): void {
  const emitted = (map: ReadonlyMap<string, string>, names: readonly string[]): string[] =>
    names.map((n) => map.get(n) ?? n);
  const scope = new Set([
    GLSL_FRAGMENT_OUTPUT,
    ...emitted(
      spelled.consts,
      m.consts.map((c) => c.name),
    ),
    ...emitted(
      spelled.vars,
      (m.vars ?? []).map((v) => v.name),
    ),
    ...emitted(
      spelled.bindings,
      m.bindings.map((b) => b.name),
    ),
    ...emitted(
      spelled.overrides,
      (m.overrides ?? []).map((o) => o.name),
    ),
    ...emitted(
      spelled.structs,
      m.structs.map((st) => st.name),
    ),
    ...emitted(
      spelled.funcs,
      m.funcs.filter((f) => stageOf(f) === undefined).map((f) => f.name),
    ),
    ...(m.externs ?? []).map((x) => x.spelling?.glsl ?? x.name),
  ]);
  for (const [name, prefixes] of entryInterfaceGlobals(m, hostStructs)) {
    const clashes = (c: string): boolean => [...prefixes].some((p) => scope.has(p + c));
    if (!clashes(members.get(name) ?? name)) continue;
    const fresh = freshSpelling(name, (c) => taken.has(c) || clashes(c), unspell);
    taken.add(fresh);
    members.set(name, fresh);
  }
}
