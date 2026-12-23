import type { ExternFnDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { externFnsOf } from '../../../core/ir/host-functions.js';

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

export function hostFunctionsUsed(m: ModuleDecl, from?: string): readonly string[] {
  const hosts = new Set(externFnsOf(m).map((f: ExternFnDecl) => f.name));
  if (hosts.size === 0) return [];
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const used = new Set<string>();
  const seen = new Set<string>();
  const work = from === undefined ? m.funcs.map((f) => f.name) : [from];
  while (work.length > 0) {
    const name = work.pop()!;
    const f = byName.get(name);
    if (f === undefined || seen.has(name)) continue;
    seen.add(name);
    for (const s of f.body) {
      const visit = (stmt: typeof s): void =>
        eachStmtExpr(
          stmt,
          (e) =>
            eachExpr(e, (x) => {
              if (x.op !== 'call') return;
              if (x.host === true && hosts.has(x.fn)) used.add(x.fn);
              else work.push(x.fn);
            }),
          visit,
        );
      visit(s);
    }
  }
  return [...used].sort();
}

export const runtimeBuildRefusal = (names: readonly string[]): string =>
  `The module needs ${listed(names)}, which the host's shader text supplies. A build for ` +
  `typeshade/runtime with a host function is not supported yet: join the text of ` +
  `emitGlslFragment() or compile() with yours in the build.`;

export const evalRefusal = (fn: string, names: readonly string[]): string =>
  `Cannot evaluate "${fn}": it uses ${listed(names.map((n) => `"${n}"`))}, which the host ` +
  `supplies, and running a host function on the CPU is not supported yet.`;
