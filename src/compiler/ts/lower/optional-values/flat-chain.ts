// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { ElementAccessExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  absentOf,
  optionalAbsence,
  optionalInner,
  optionalT,
  type Absence,
} from '../../optional.js';
import { absentUnion } from '../../union/coerce.js';
import { unionAbsence, unionMembers, unionT } from '../../union/registry.js';
import { intoUnion } from '../../union/widen.js';
import { convertOptional } from '../optional-values.js';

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
  const absence = unionAbsence(member.type);
  if (absence === 0) return undefined;
  const type = unionT(unionMembers(member.type)!, absence | 1);
  return {
    there: intoUnion(member, type, node, sourceFile, scope, diagnostics),
    absent: absentUnion(type, 'undefined', structs)!,
  };
}
