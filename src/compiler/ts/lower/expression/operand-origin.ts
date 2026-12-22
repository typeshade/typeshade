import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { provenTyped } from '../../abstract-const.js';
import { kindlessSource } from '../../abstract-const/kindless-source.js';
import { kindlessOrigin } from '../../lit-coerce.js';
import { statesType } from '../../written-literal.js';
import { intElem } from './operand-shapes.js';

export function operandOrigin(
  e: Expr,
  n: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): 'kindless' | 'written' | 'typed' {
  if (statesType(n)) return 'typed';
  if (kindlessSource(n)) return 'kindless';
  const ir = kindlessOrigin(e, (name) => scope.resolveIr(name), sourceFile);
  if (ir !== 'typed' || intElem(e.type) === undefined || e.type.kind !== 'scalar') return ir;
  return provenTyped(n) ? 'typed' : 'kindless';
}
