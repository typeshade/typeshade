import type { SourceFile } from 'typescript/ast';
import type { BinOp, Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { noteZeroDivision } from '../../abstract-const.js';
import { retractKindlessRefusal } from '../../lit-coerce.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { moduleRunTimeSentence } from '../module-run-time-sentence.js';
import { divisorIsZero, writtenIntegerOperand } from './operand-reads.js';
import { operandOrigin } from './operand-origin.js';
import { intElem } from './operand-shapes.js';
import { isLiteralOne } from '../../abstract-const/literal-one.js';
import type { BinaryParts } from './binary-parts.js';

export interface ModuleZeroDivision {
  readonly value: Expr | undefined;
}

export function moduleZeroDivision(
  bop: BinOp,
  left: Expr,
  right: Expr,
  parts: BinaryParts,
  site: {
    readonly sourceFile: SourceFile;
    readonly scope: LoweringScope;
    readonly diagnostics: TsCompilerDiagnostic[];
    readonly contextual: ShaderType | undefined;
  },
): ModuleZeroDivision | undefined {
  const { sourceFile, scope, diagnostics, contextual } = site;
  const kind = scope.moduleScopeKind();
  const divisor = parts.right;
  if (
    kind === undefined ||
    (bop !== '/' && bop !== '%') ||
    isLiteralOne(divisor) ||
    !divisorIsZero(right, scope)
  ) {
    return undefined;
  }
  if (intElem(left.type) === undefined && scope.f64ConstantType()?.kind !== 'f64') return undefined;
  const typed =
    operandOrigin(left, parts.left, scope, sourceFile) === 'typed' ||
    operandOrigin(right, divisor, scope, sourceFile) === 'typed';
  const integerPosition = contextual !== undefined && intElem(contextual) !== undefined;
  const kindlessQuotient =
    !typed &&
    integerPosition &&
    writtenIntegerOperand(parts.left) &&
    writtenIntegerOperand(divisor);
  if (kindlessQuotient) return undefined;
  if (intElem(left.type) !== undefined && (!typed || left.type.kind !== 'scalar')) return undefined;
  retractKindlessRefusal(left);
  retractKindlessRefusal(right);
  noteZeroDivision(parts.site);
  if (intElem(left.type) !== undefined) {
    return { value: bop === '/' ? left : { op: 'lit', type: left.type, value: 0 } };
  }
  pushDiag(
    diagnostics,
    sourceFile,
    divisor,
    moduleRunTimeSentence(parts.site.getText(sourceFile), kind),
    TS_CODES.TYPE_MISMATCH,
  );
  return { value: undefined };
}
