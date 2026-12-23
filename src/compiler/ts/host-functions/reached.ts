import type { Expr, ModuleDecl } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { externFnsOf, externVarsOf } from '../../../core/ir/host-functions.js';

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

export function hostSymbolsUsed(m: ModuleDecl, from?: string): readonly string[] {
  const functions = new Set(externFnsOf(m).map((f) => f.name));
  const globals = new Set(externVarsOf(m).map((v) => v.name));
  if (functions.size === 0 && globals.size === 0) return [];
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const used = new Set<string>();
  const seen = new Set<string>();
  const work = from === undefined ? m.funcs.map((f) => f.name) : [from];
  const read = (x: Expr): void => {
    if (x.op === 'externref' && globals.has(x.name)) used.add(x.name);
    if (x.op !== 'call') return;
    if (x.host === true && functions.has(x.fn)) used.add(x.fn);
    else work.push(x.fn);
  };
  while (work.length > 0) {
    const name = work.pop()!;
    const f = byName.get(name);
    if (f === undefined || seen.has(name)) continue;
    seen.add(name);
    for (const s of f.body) {
      const visit = (stmt: typeof s): void => eachStmtExpr(stmt, (e) => eachExpr(e, read), visit);
      visit(s);
    }
  }
  return [...used].sort();
}

type Kind = 'function' | 'global' | 'symbol';

function kindOf(m: ModuleDecl, names: readonly string[]): Kind {
  const functions = new Set(externFnsOf(m).map((f) => f.name));
  const count = names.filter((n) => functions.has(n)).length;
  return count === names.length ? 'function' : count === 0 ? 'global' : 'symbol';
}

export const runtimeBuildRefusal = (m: ModuleDecl, names: readonly string[]): string =>
  `The module needs ${listed(names)}, which the host's shader text supplies. A build for ` +
  `typeshade/runtime with a host ${kindOf(m, names)} is not supported yet: join the text of ` +
  `emitGlslFragment() or compile() with yours in the build.`;

const ON_THE_CPU: Readonly<Record<Kind, string>> = {
  function: 'running a host function',
  global: 'reading a host global',
  symbol: 'supplying a host symbol',
};

export const evalRefusal = (m: ModuleDecl, fn: string, names: readonly string[]): string =>
  `Cannot evaluate "${fn}": it uses ${listed(names.map((n) => `"${n}"`))}, which the host ` +
  `supplies, and ${ON_THE_CPU[kindOf(m, names)]} on the CPU is not supported yet.`;
