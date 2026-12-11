// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { kernelWorkgroups } from '../../kernel-workgroup.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { collectLocals } from '../opt/expr-utils.js';
import { mapExpr } from '../opt/ir-transform.js';
import { proveKernels, type KernelProof } from '../parallel-loop.js';
import { KERNEL_ENTRY_NAMES, KERNEL_WRITER_NAMES, declaredNames } from './names.js';

export interface RespelledBody {
  readonly body: readonly Stmt[];
  readonly spelled: ReadonlyMap<string, string>;
}

export interface RespelledKernel {
  readonly fn: FuncDecl;
  readonly module: ModuleDecl;
  readonly proof: KernelProof;
  readonly authored: ReadonlyMap<string, string>;
}

export function respellKernelLocals(body: readonly Stmt[], taken: Iterable<string>): RespelledBody {
  const declared = new Set<string>();
  collectLocals(body, declared);
  const clashing = [...declared].filter((name) => KERNEL_ENTRY_NAMES.has(name));
  const spelled = new Map<string, string>();
  if (clashing.length === 0) return { body, spelled };
  const used = new Set([...taken, ...declared, ...KERNEL_WRITER_NAMES]);
  for (const name of clashing) {
    let n = 1;
    while (used.has(`${name}_${String(n)}`)) n++;
    const fresh = `${name}_${String(n)}`;
    used.add(fresh);
    spelled.set(name, fresh);
  }
  const rename = (e: Expr): Expr =>
    mapExpr(e, (x) =>
      x.op === 'varref' && spelled.has(x.name) ? { ...x, name: spelled.get(x.name)! } : x,
    );
  const go = (s: Stmt): Stmt => {
    const named =
      (s.s === 'let' || s.s === 'var') && spelled.has(s.name)
        ? { ...s, name: spelled.get(s.name)! }
        : s;
    const walked = mapStmtExpr(named, rename, go);
    if (walked.s === 'for' && walked.counted !== undefined && spelled.has(walked.counted.name))
      return { ...walked, counted: { ...walked.counted, name: spelled.get(walked.counted.name)! } };
    return walked;
  };
  return { body: body.map(go), spelled };
}

export function respelledKernel(
  f: FuncDecl,
  m: ModuleDecl,
  proof: KernelProof,
): RespelledKernel | undefined {
  if (proof.shape !== undefined) return undefined;
  const taken = [...declaredNames(m), ...f.params.map((p) => p.name)];
  const { body, spelled } = respellKernelLocals(f.body, taken);
  if (spelled.size === 0) return undefined;
  const fn: FuncDecl = { ...f, body: [...body] };
  const declared = kernelWorkgroups.get(f);
  if (declared !== undefined) kernelWorkgroups.set(fn, declared);
  const module: ModuleDecl = { ...m, funcs: m.funcs.map((x) => (x === f ? fn : x)) };
  const proved = proveKernels(module).find((p) => p.fn === f.name);
  if (proved === undefined) return undefined;
  return {
    fn,
    module,
    proof: proved,
    authored: new Map([...spelled].map(([name, fresh]) => [fresh, name])),
  };
}

export function authoredIn<T extends object>(result: T, authored: ReadonlyMap<string, string>): T {
  const reason = (text: string): string =>
    [...authored].reduce((s, [fresh, name]) => s.split(`"${fresh}"`).join(`"${name}"`), text);
  const out = { ...result } as Record<string, unknown>;
  for (const key of ['noGpu', 'noWebgl2'])
    if (typeof out[key] === 'string') out[key] = reason(out[key]);
  return out as T;
}
