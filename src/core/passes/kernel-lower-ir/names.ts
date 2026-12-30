// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { ModuleDecl, Stmt } from '../../ir/nodes.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { moduleUsesF64 } from '../fp64-lower/usage.js';
import { WGSL_RESERVED } from '../../reserved-words.js';
import { ownNames } from '../fresh-names.js';
import type { KernelProof } from '../parallel-loop.js';

export const KERNEL_ENTRY_NAMES: ReadonlySet<string> = new Set(
  '_k _kc _live _gid _nwg _wid _out _p _c'.split(' '),
);

export const KERNEL_WRITER_NAMES: ReadonlySet<string> = new Set([
  ...KERNEL_ENTRY_NAMES,
  ...'_start _n _dispatch'.split(' '),
]);

const kernelReservedWgsl = (name: string): boolean =>
  WGSL_RESERVED.has(name) || KERNEL_WRITER_NAMES.has(name);

export function moduleScopeNames(m: ModuleDecl): Set<string> {
  return new Set([
    ...m.consts.map((c) => c.name),
    ...(m.overrides ?? []).map((o) => o.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...m.structs.map((s) => s.name),
    ...m.funcs.map((x) => x.name),
  ]);
}

export function declaredNames(m: ModuleDecl): Set<string> {
  const names = new Set<string>([
    ...m.consts.map((c) => c.name),
    ...m.bindings.map((b) => b.name),
    ...(m.overrides ?? []).map((o) => o.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...m.structs.flatMap((s) => [s.name, ...s.fields.map((x) => x.name)]),
    ...m.funcs.map((x) => x.name),
  ]);
  const collect = (body: readonly Stmt[]): void => {
    for (const st of body) {
      if (st.s === 'let' || st.s === 'var') names.add(st.name);
      mapStmtExpr(
        st,
        (e) => e,
        (child) => {
          collect([child]);
          return child;
        },
      );
    }
  };
  for (const fn of m.funcs) {
    fn.params.forEach((p) => names.add(p.name));
    collect(fn.body);
  }
  return names;
}

export const emulationNamesOf = (m: ModuleDecl): ((name: string) => boolean) => {
  const emulated = moduleUsesF64(m);
  return (name) => emulated && (name === '_fp64' || name === '_fp64_g');
};

export const kernelReservedIn = (m: ModuleDecl): ((name: string) => boolean) => {
  const guarded = moduleUsesF64(m);
  return (name) => kernelReservedWgsl(name) || (guarded && name === '_fp64');
};

export function spellArrayBindings(
  params: readonly string[],
  declared: ReadonlySet<string>,
  reserved: (name: string) => boolean,
): ReadonlyMap<string, string> {
  const used = new Set(declared);
  const out = new Map<string, string>();
  for (const name of params) {
    if (!reserved(name)) continue;
    for (let i = 0; ; i++) {
      const candidate = i === 0 ? `${name}_` : `${name}_${i}`;
      if (!reserved(candidate) && !used.has(candidate)) {
        used.add(candidate);
        out.set(name, candidate);
        break;
      }
    }
  }
  return out;
}

export function argsFieldNames(
  scalars: readonly string[],
  proof: KernelProof,
  stores: boolean,
  pushed: number,
): ReadonlyMap<string, string> {
  const loops = proof.loops.flatMap((v, j) => (v.ok ? [{ v, j }] : []));
  const parts = loops.some(
    ({ v }) => v.reductions.length > 0 || v.writes.some((w) => w.kind === 'append'),
  );
  const made = new Set([
    '_start',
    '_n',
    ...(parts ? ['_in', '_out'] : []),
    ...loops.flatMap(({ v, j }) => (stores && v.reductions.length > 0 ? [`_at${String(j)}`] : [])),
    ...Array.from({ length: pushed }, (_, k) => `_off${String(k)}`),
  ]);
  const own = ownNames([...made, ...scalars]);
  return new Map(scalars.filter((name) => made.has(name)).map((name) => [name, own(name)]));
}
