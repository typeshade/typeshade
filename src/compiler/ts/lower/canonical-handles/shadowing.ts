import { isHeldName, madeHint, madeNamer } from '../../../../core/ir/marked-names.js';
import { stageOf, type FuncDecl } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import type { Stmt } from '../../../../core/ir/nodes.js';
import { memoryOf } from '../../../../core/passes/effects/shared-memory.js';
import { namesIn } from '../../function-values/cells/index-names.js';
import type { HandleTypes } from './parts.js';
import { renameWithin } from '../../settle-made-names.js';

function callsForHandle(f: FuncDecl, types: HandleTypes): boolean {
  let found = false;
  const visit = (s: Stmt): void =>
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= x.op === 'call' && types.holds(x.type);
        }),
      visit,
    );
  f.body.forEach(visit);
  return found;
}

const nameInSource = (name: string): string => (isHeldName(name) ? madeHint(name) : name);

export interface ModuleNames {
  readonly all: ReadonlySet<string>;
  readonly handles: ReadonlySet<string>;
}

export function uncoverModuleNames(
  f: FuncDecl,
  { all, handles }: ModuleNames,
  types: HandleTypes,
): void {
  if (f.kernel === true) return;
  const isEntry = stageOf(f) !== undefined;
  const covering = f.params.filter(
    (p) => all.has(nameInSource(p.name)) && (!isEntry || p.builtin !== undefined),
  );
  if (covering.length === 0) return;
  const inserts = callsForHandle(f, types);
  const renamed = covering.filter(
    (p) => memoryOf(p.type) !== undefined || (inserts && handles.has(nameInSource(p.name))),
  );
  if (renamed.length === 0) return;
  const fresh = madeNamer(namesIn(f));
  renameWithin(f, new Map(renamed.map((p) => [p.name, fresh(nameInSource(p.name))])));
}
