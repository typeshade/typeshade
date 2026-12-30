import { definedNames, type HostDefinitions } from '../../core/host-definitions.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { isBarrierIntrinsic } from '../../core/intrinsics.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';
import type { HostBodies } from '../../core/results/facts.js';
import { authoredOf } from '../../core/host-spelling.js';
import { listed } from '../../core/host-refusal.js';
import { hostSymbolsUsed, isExternFn } from '../../core/ir/host-functions.js';
import type { FuncDecl, ModuleDecl, Stmt } from '../../core/ir/index.js';

function waits(f: FuncDecl): boolean {
  let found = false;
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op !== 'call') return;
          found ||= x.fn === 'workgroupUniformLoad' || isBarrierIntrinsic(x.fn);
        }),
      visit,
    );
  f.body.forEach(visit);
  return found;
}

export function bodiesOf(given: HostDefinitions | undefined): HostBodies {
  const defined = definedNames(given);
  if (given === undefined) return { defined, waiting: new Set() };
  const { module, functions } = given;
  const waiting = [...functions].filter(([, own]) => {
    const roots = module.funcs.filter((f) => f.name === own);
    const reached = reachFrom(module, roots).fns;
    return module.funcs.some((f) => reached.has(f.name) && waits(f));
  });
  return { defined, waiting: new Set(waiting.map(([declared]) => declared)) };
}

export interface HostUse {
  readonly functions: readonly string[];
  readonly values: readonly string[];
}

const plural = (names: readonly string[], one: string): string =>
  `the host ${one}${names.length > 1 ? 's' : ''} ${listed(names)}`;

function split(m: ModuleDecl, names: Iterable<string>): HostUse {
  const functions = new Set((m.externs ?? []).filter(isExternFn).map((x) => authoredOf(x.name)));
  const sorted = [...names].sort();
  return {
    functions: sorted.filter((n) => functions.has(n)),
    values: sorted.filter((n) => !functions.has(n)),
  };
}

export function noDefinition(m: ModuleDecl, missing: ReadonlySet<string>): string {
  const { functions, values } = split(m, missing);
  const parts = [
    ...(functions.length > 0 ? [`calls ${plural(functions, 'function')}`] : []),
    ...(values.length > 0 ? [`reads ${plural(values, 'value')}`] : []),
  ];
  const give = functions.length + values.length > 1 ? 'them' : 'it';
  const body = values.length === 0 && functions.length === 1 ? 'its body' : give;
  return `it ${parts.join(' and ')}: give ${body} with --host`;
}

export function hostUse(m: ModuleDecl, given: HostDefinitions): HostUse {
  const used = hostSymbolsUsed(m)
    .map(authoredOf)
    .filter((n) => given.functions.has(n) || given.values.has(n));
  return split(m, used);
}

export function hostLines(file: string, use: HostUse): string {
  return [
    ...(use.functions.length > 0
      ? [`host functions from ${file}: ${use.functions.join(', ')}`]
      : []),
    ...(use.values.length > 0 ? [`host values from ${file}: ${use.values.join(', ')}`] : []),
  ].join('\n');
}
