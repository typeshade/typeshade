// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import type { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { typeKey } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { arithOperator, compareOperator } from '../lower/expression/operators.js';
import { pushDiag } from '../lower/push-diag.js';
import { dispatchOnTags, type CaseOperand, type TaggedOperand } from './dispatch.js';
import { isLiteralOne, type LiteralOne } from '../abstract-const/literal-one.js';
import { converted, isInteger } from './mix.js';
import { unionMembers } from './registry.js';
import { writtenNumber, type Written } from './written.js';

interface Side {
  readonly node: Expression | LiteralOne;
  readonly case: CaseOperand | undefined;
  readonly written: Written;
}

const kindOf = (s: Side): string =>
  s.case === undefined ? (s.written ?? 'other') : typeKey(s.case.value.type);

const writtenOf = (operand: Expression | LiteralOne): Written =>
  isLiteralOne(operand) ? 'integer' : writtenNumber(operand);

export interface UnionBinaryParts {
  readonly site: Expression;
  readonly operator: SyntaxKind;
  readonly operatorText: string;
  readonly left: Expression;
  readonly right: Expression | LiteralOne;
  readonly lowerCase: (diagnostics: TsCompilerDiagnostic[]) => Expr | undefined;
}

export const lowerUnionBinary = (
  node: BinaryExpression,
  left: Expr,
  right: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-union-op' =>
  lowerUnionBinaryOf(
    {
      site: node,
      operator: node.operatorToken.kind,
      operatorText: node.operatorToken.getText(sourceFile),
      left: node.left,
      right: node.right,
      lowerCase: (out) => scope.lower.expression(node, sourceFile, scope, out),
    },
    left,
    right,
    sourceFile,
    scope,
    diagnostics,
  );

export function lowerUnionBinaryOf(
  parts: UnionBinaryParts,
  left: Expr,
  right: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-union-op' {
  const arith = arithOperator(parts.operator);
  if (arith === undefined && compareOperator(parts.operator) === undefined) {
    return 'not-a-union-op';
  }
  const leftMembers = unionMembers(left.type);
  const rightMembers = unionMembers(right.type);
  if (leftMembers === undefined && rightMembers === undefined) return 'not-a-union-op';
  const hasFloat = [...(leftMembers ?? []), ...(rightMembers ?? [])].some(
    (m) => typeKey(m) === 'f32',
  );
  const operator = parts.operatorText;
  const operands: TaggedOperand[] = [];
  for (const [operand, value] of [
    [parts.left, left],
    [parts.right, right],
  ] as const) {
    if (!isLiteralOne(operand) && writtenNumber(operand) === undefined) {
      operands.push({ node: operand, value });
    }
  }
  const refuse = (message: string, out: TsCompilerDiagnostic[]): undefined => {
    pushDiag(out, sourceFile, parts.site, message, TS_CODES.TYPE_MISMATCH);
    return undefined;
  };
  return dispatchOnTags(
    parts.site,
    operands,
    {
      prepare(cases, out) {
        const side = (n: Expression | LiteralOne): Side => ({
          node: n,
          case: cases.find((c) => c.node === n),
          written: writtenOf(n),
        });
        const [a, b] = [side(parts.left), side(parts.right)];
        const [ka, kb] = [kindOf(a), kindOf(b)];
        const text = parts.site.getText(sourceFile).replace(/\s+/g, ' ');
        if ((ka === 'i32' && kb === 'u32') || (ka === 'u32' && kb === 'i32'))
          return refuse(
            `Cannot ${operator} an i32 and a u32: "${text}" meets an i32 case with a u32 case, ` +
              `and neither type holds the other's range. Convert one side with i32(n) or u32(n).`,
            out,
          );
        const integerA = isInteger(ka) || ka === 'integer';
        const integerB = isInteger(kb) || kb === 'integer';
        if (arith === '/' && integerA && integerB)
          return refuse(
            `Cannot / ${isInteger(ka) ? ka : kb} and ${isInteger(kb) ? kb : ka}: "${text}" would divide ` +
              `integers in one case, and a division of numbers is not an integer division. ` +
              `Convert one side first, e.g. f32(n) / m.`,
            out,
          );
        const floatA = ka === 'f32' || (ka === 'float' && hasFloat);
        const floatB = kb === 'f32' || (kb === 'float' && hasFloat);
        const adjusted = cases.map((c) => {
          if (floatA && isInteger(kb) && c === b.case) return converted(b.case!);
          if (floatB && isInteger(ka) && c === a.case) return converted(a.case!);
          return c;
        });
        return adjusted;
      },
      lower: parts.lowerCase,
    },
    scope,
    sourceFile,
    diagnostics,
  );
}
