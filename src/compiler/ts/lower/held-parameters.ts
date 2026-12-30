// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { heldName } from '../../../core/ir/marked-names.js';
import { irNameOf } from '../binding-model.js';
import type { LoweringScope } from '../context.js';
import { renameParam } from './authored-param-name.js';

function sharesAVarref(name: string, scope: LoweringScope): boolean {
  const value = scope.resolveModuleValue(name);
  if (value === undefined || irNameOf(value) !== name) return false;
  return value.kind === 'modvar' || value.kind === 'binding';
}

const keepsItsNames = (fn: FuncDecl | undefined): boolean =>
  fn === undefined || fn.stage !== undefined || fn.kernel === true;

export const paramIrName = (
  name: string,
  scope: LoweringScope,
  fn: FuncDecl | undefined,
): string => (!keepsItsNames(fn) && sharesAVarref(name, scope) ? heldName(name) : name);

export function holdParameters(fn: FuncDecl, from: number, scope: LoweringScope): void {
  for (const param of fn.params.slice(from)) {
    const name = paramIrName(param.name, scope, fn);
    if (name !== param.name) renameParam(param, name);
  }
}
