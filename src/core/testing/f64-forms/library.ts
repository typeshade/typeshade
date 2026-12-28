import { DF64_SCALARS } from '../../fp64/df64-lib.js';
import type { FuncDecl, ModuleDecl } from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { fp64Lower, type Fp64Flavor } from '../../passes/fp64-lower.js';
import { helperCallees } from '../../passes/fp64-lower/usage.js';
import { MATRIX_FORMS } from './matrix.js';
import { moduleOf } from './parity.js';
import { SCALAR_FORMS } from './scalar.js';
import { VECTOR_FORMS } from './vector.js';

export function writtenHelpers(): readonly FuncDecl[] {
  const found = new Map<string, FuncDecl>();
  const add = (decl: FuncDecl): void => {
    if (found.has(decl.name)) return;
    for (const [name, callee] of helperCallees(decl)) add(callee ?? DF64_SCALARS.get(name)!);
    found.set(decl.name, decl);
  };
  [...DF64_SCALARS.values()].forEach(add);
  return [...found.values()];
}

export const loweredForms = (flavor: Fp64Flavor): ModuleDecl =>
  fp64Lower(moduleOf([...SCALAR_FORMS, ...VECTOR_FORMS, ...MATRIX_FORMS]), { flavor });

export const helpersOf = (m: ModuleDecl): readonly FuncDecl[] =>
  m.funcs.filter((f) => f.name.startsWith('df64_'));

export function callsIn(decl: FuncDecl): readonly string[] {
  const out: string[] = [];
  for (const s of decl.body)
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (x.op === 'call') out.push(x.fn);
      }),
    );
  return out;
}
