import type { ModuleDecl, Stmt } from '../../ir/nodes.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { WGSL_RESERVED } from '../../reserved-words.js';

export const KERNEL_ENTRY_NAMES: ReadonlySet<string> = new Set(
  '_k _kc _live _gid _nwg _wid _out _p _c'.split(' '),
);

export const KERNEL_WRITER_NAMES: ReadonlySet<string> = new Set([
  ...KERNEL_ENTRY_NAMES,
  ...'_start _n _dispatch'.split(' '),
]);

export function argsRefusal(
  taken: ReadonlySet<string>,
  argsStruct: string,
  argsBinding: string,
): string | undefined {
  if (taken.has(argsStruct) || taken.has(argsBinding))
    return `the module already declares "${argsBinding}", the name the call's uniform takes`;
  return undefined;
}

export const kernelReservedWgsl = (name: string): boolean =>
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

export function webgpuClash(
  structs: readonly {
    readonly name: string;
    readonly fields: readonly { readonly name: string }[];
  }[],
  argsStruct: string,
): { readonly noWebgpu: string } | Record<string, never> {
  const seen = new Set<string>();
  for (const field of structs.find((s) => s.name === argsStruct)?.fields ?? []) {
    if (seen.has(field.name))
      return {
        noWebgpu: `the parameter "${field.name}" has the name of a field that the call's args struct holds itself`,
      };
    seen.add(field.name);
  }
  return {};
}
