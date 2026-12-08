// Implements: Rule 3.2, Rule 6.6 (docs/language-design.md; traced in reqs/).
import type { ModuleDecl } from './ir/index.js';
import { freshSpelling } from './passes/variable-names.js';
import { stageOf } from './ir/index.js';
import { ioAttrOf } from './ir/entry-io.js';
import { GLSL_WRITER_GLOBALS } from './reserved-words.js';

export const GLSL_FRAGMENT_OUTPUT = '_ret';
export const glslVertexInputName = (name: string): string =>
  name.startsWith('_') ? `a0${name}` : `a_${name}`;

export function entryInterfaceGlobals(
  m: ModuleDecl,
  hostStructs: ReadonlySet<string>,
): ReadonlyMap<string, ReadonlySet<boolean>> {
  const structs = new Map(m.structs.map((s) => [s.name, s] as const));
  const out = new Map<string, Set<boolean>>();
  const add = (name: string, vertexInput: boolean): void => {
    const kinds = out.get(name) ?? new Set<boolean>();
    kinds.add(vertexInput);
    out.set(name, kinds);
  };
  const addAll = (
    type: { readonly kind: string; readonly name?: string },
    bare: { readonly name: string; readonly builtin?: string } | undefined,
    vertexInput: boolean,
  ): void => {
    const decl = type.kind === 'struct' ? structs.get(type.name!) : undefined;
    if (decl === undefined) {
      if (bare !== undefined && ioAttrOf(bare).builtin === undefined) add(bare.name, vertexInput);
      return;
    }
    if (hostStructs.has(decl.name)) return;
    for (const field of decl.fields)
      if (ioAttrOf(field).builtin === undefined) add(field.name, vertexInput);
  };
  for (const f of m.funcs) {
    const stage = stageOf(f);
    if (stage !== 'vertex' && stage !== 'fragment') continue;
    const vertexInput = stage === 'vertex';
    for (const p of f.params) addAll(p.type, p, vertexInput);
    addAll(f.ret, undefined, false);
  }
  return out;
}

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
    ...GLSL_WRITER_GLOBALS,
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
  for (const [name, kinds] of entryInterfaceGlobals(m, hostStructs)) {
    const clashes = (c: string): boolean =>
      [...kinds].some((vertexInput) =>
        vertexInput
          ? scope.has(glslVertexInputName(c)) || GLSL_WRITER_GLOBALS.has(c)
          : scope.has(c),
      );
    if (!clashes(members.get(name) ?? name)) continue;
    const fresh = freshSpelling(name, (c) => taken.has(c) || clashes(c), unspell);
    taken.add(fresh);
    members.set(name, fresh);
  }
}
