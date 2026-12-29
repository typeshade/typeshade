// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { ElementAccessExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { typeKey } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  absentOf,
  optionalAbsence,
  optionalInner,
  optionalT,
  type Absence,
} from '../../optional.js';
import { optionalHelper } from '../../optional/helpers.js';
import { absentUnion } from '../../union/coerce.js';
import { holdingAbsence } from '../../union/absent-states.js';
import { unionAbsence } from '../../union/registry.js';
import { intoUnion } from '../../union/widen.js';
import { convertOptional } from '../optional-values.js';
import { readsOnce } from './operands.js';

export interface FlatLink {
  readonly there: Expr | undefined;
  readonly absent: Expr;
}

export function flatLink(
  member: Expr,
  node: PropertyAccessExpression | ElementAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FlatLink | undefined {
  const structs = (name: string) => scope.structByName(name);
  const inner = optionalInner(member.type);
  if (inner !== undefined) {
    const type = optionalT(inner, (optionalAbsence(member.type)! | 1) as Absence);
    return {
      there: convertOptional(member, type, node, sourceFile, scope, diagnostics),
      absent: absentOf(type, inner, structs, 1),
    };
  }
  if (unionAbsence(member.type) === 0) return undefined;
  const type = holdingAbsence(member.type, 1);
  const widen = (v: Expr) => intoUnion(v, type, node, sourceFile, scope, diagnostics);
  return {
    there:
      readsOnce(member) || scope.canHoist()
        ? widen(member)
        : optionalHelper(`link_${typeKey(type)}`, [member], ([v]) => widen(v!)!),
    absent: absentUnion(type, 'undefined', structs)!,
  };
}
