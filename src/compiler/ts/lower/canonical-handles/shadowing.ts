import { madeNamer } from '../../../../core/ir/marked-names.js';
import { stageOf, type FuncDecl } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import type { Stmt } from '../../../../core/ir/nodes.js';
import { isMemoryName } from '../../../../core/passes/caller-memory.js';
import { memoryOf } from '../../../../core/passes/effects/shared-memory.js';
import { namesIn } from '../../function-values/cells/index-names.js';
import { renameWithin } from '../../settle-made-names.js';

function callsForHandle(f: FuncDecl): boolean {
  let found = false;
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= x.op === 'call' && isMemoryName(x.type);
        }),
      visit,
    );
  f.body.forEach(visit);
  return found;
}

export interface ModuleNames {
  readonly all: ReadonlySet<string>;
  readonly handles: ReadonlySet<string>;
}

export function uncoverModuleNames(f: FuncDecl, { all, handles }: ModuleNames): void {
  if (f.kernel === true) return;
  const isEntry = stageOf(f) !== undefined;
  const covering = f.params.filter((p) => all.has(p.name) && (!isEntry || p.builtin !== undefined));
  if (covering.length === 0) return;
  const inserts = callsForHandle(f);
  const renamed = covering.filter(
    (p) => memoryOf(p.type) !== undefined || (inserts && handles.has(p.name)),
  );
  if (renamed.length === 0) return;
  const fresh = madeNamer(namesIn(f));
  renameWithin(f, new Map(renamed.map((p) => [p.name, fresh(p.name)])));
}
