import type { Expr, FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { stageOf } from '../ir/nodes.js';
import { withoutKernels } from '../ir/kernels.js';
import { isRuntimeArray } from './kernel-lower-ir/walk.js';
import { declaredNames } from './kernel-lower-ir/names.js';
import { bodyHasRaw } from './opt/expr-utils.js';
import { renameDeclared } from './rename-declared.js';
import { rewriteExprsInFunc } from './rename-varrefs.js';
import { freshSpelling } from './variable-names.js';

const holdsArrays = (f: FuncDecl): boolean =>
  stageOf(f) === undefined && f.params.some((p) => isRuntimeArray(p.type));

export function bindArrayParams(authored: ModuleDecl): ModuleDecl {
  const m = withoutKernels(authored);
  const holders = new Map(m.funcs.filter(holdsArrays).map((f) => [f.name, f]));
  if (holders.size === 0 || m.funcs.some((f) => bodyHasRaw(f.body))) return m;
  const taken = declaredNames(m);
  const copies = new Map<string, Map<string, FuncDecl>>();
  let unbound = false;

  const copyOf = (f: FuncDecl, arrays: ReadonlyMap<string, Expr>): FuncDecl => {
    const mine = copies.get(f.name) ?? new Map<string, FuncDecl>();
    copies.set(f.name, mine);
    const key = [...arrays.values()].map((a) => (a.op === 'varref' ? a.name : '')).join();
    const made = mine.get(key);
    if (made !== undefined) return made;
    const name =
      mine.size === 0
        ? f.name
        : freshSpelling(
            f.name,
            (n) => taken.has(n),
            () => false,
          );
    taken.add(name);
    const own = renameDeclared(
      { ...f, params: f.params.filter((p) => !isRuntimeArray(p.type)) },
      new Set(key.split(',')),
      taken,
    );
    const body: FuncDecl['body'][number][] = [];
    const copy: FuncDecl = { ...own, name, body };
    mine.set(key, copy);
    const placed = rewriteExprsInFunc(own, (e) =>
      (e.op === 'param' || e.op === 'varref') && isRuntimeArray(e.type)
        ? (arrays.get(e.name) ?? e)
        : bindCall(e),
    );
    body.push(...placed.body);
    return copy;
  };

  const bindCall = (e: Expr): Expr => {
    if (e.op !== 'call') return e;
    const callee = holders.get(e.fn);
    if (callee === undefined || callee.params.length !== e.args.length) return e;
    const arrays = new Map<string, Expr>();
    for (const [i, p] of callee.params.entries()) {
      if (!isRuntimeArray(p.type)) continue;
      const arg = e.args[i]!;
      if (arg.op !== 'varref') unbound = true;
      arrays.set(p.name, arg);
    }
    if (unbound) return e;
    const copy = copyOf(callee, arrays);
    const args = e.args.filter((_, i) => !isRuntimeArray(callee.params[i]!.type));
    return { ...e, fn: copy.name, args, declRef: copy };
  };

  const kept = new Map(
    m.funcs.filter((f) => !holdsArrays(f)).map((f) => [f, rewriteExprsInFunc(f, bindCall)]),
  );
  if (unbound) return m;
  return {
    ...m,
    funcs: m.funcs.flatMap((f) => {
      const own = kept.get(f);
      return own !== undefined ? [own] : [...(copies.get(f.name)?.values() ?? [])];
    }),
  };
}
