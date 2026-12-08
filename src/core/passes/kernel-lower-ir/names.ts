import type { FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { WGSL_RESERVED } from '../../reserved-words.js';
import { isRuntimeArray } from './walk.js';

export const KERNEL_WRITER_NAMES: ReadonlySet<string> = new Set(
  '_k _kc _live _gid _nwg _wid _start _n _dispatch _out'.split(' '),
);

const isKernelArgsField = (name: string): boolean =>
  /^(?:_start|_n|_in|_out|_at\d+|_off\d+)$/u.test(name);

export function argsRefusal(
  f: FuncDecl,
  taken: ReadonlySet<string>,
  argsStruct: string,
  argsBinding: string,
): string | undefined {
  const clash = f.params.find((p) => !isRuntimeArray(p.type) && isKernelArgsField(p.name));
  if (clash !== undefined)
    return `the parameter "${clash.name}" has the name of a field that the call's own uniform holds`;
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
