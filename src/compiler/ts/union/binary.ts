// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, typeKey } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { arithOperator, compareOperator } from '../lower/expression/operators.js';
import { pushDiag } from '../lower/push-diag.js';
import { dispatchOnTags, type CaseOperand } from './dispatch.js';
import { unionMembers } from './registry.js';
import { writtenNumber, type Written } from './written.js';

const isInteger = (key: string): boolean => key === 'i32' || key === 'u32';

interface Side {
  readonly node: ts.Expression;
  readonly case: CaseOperand | undefined;
  readonly written: Written;
}

const kindOf = (s: Side): string =>
  s.case === undefined ? (s.written ?? 'other') : typeKey(s.case.value.type);

function converted(side: Side): CaseOperand {
  const c = side.case!;
  return { ...c, value: { op: 'call', type: f32T, fn: 'f32', args: [c.value] } };
}

export function lowerUnionBinary(
  node: ts.BinaryExpression,
  left: Expr,
  right: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-union-op' {
  const token = node.operatorToken.kind;
  const arith = arithOperator(token);
  if (arith === undefined && compareOperator(token) === undefined) return 'not-a-union-op';
  const leftMembers = unionMembers(left.type);
  const rightMembers = unionMembers(right.type);
  if (leftMembers === undefined && rightMembers === undefined) return 'not-a-union-op';
  const hasFloat = [...(leftMembers ?? []), ...(rightMembers ?? [])].some(
    (m) => typeKey(m) === 'f32',
  );
  const operator = node.operatorToken.getText(sourceFile);
  const operands = [
    { node: node.left, value: left },
    { node: node.right, value: right },
  ].filter((o) => writtenNumber(o.node) === undefined);
  const refuse = (message: string, out: TsCompilerDiagnostic[]): undefined => {
    pushDiag(out, sourceFile, node, message, TS_CODES.TYPE_MISMATCH);
    return undefined;
  };
  return dispatchOnTags(
    node,
    operands,
    {
      prepare(cases, out) {
        const side = (n: ts.Expression): Side => ({
          node: n,
          case: cases.find((c) => c.node === n),
          written: writtenNumber(n),
        });
        const [a, b] = [side(node.left), side(node.right)];
        const [ka, kb] = [kindOf(a), kindOf(b)];
        const text = node.getText(sourceFile).replace(/\s+/g, ' ');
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
          if (floatA && isInteger(kb) && c === b.case) return converted(b);
          if (floatB && isInteger(ka) && c === a.case) return converted(a);
          return c;
        });
        return adjusted;
      },
      lower: (out) => scope.lower.expression(node, sourceFile, scope, out),
    },
    scope,
    sourceFile,
    diagnostics,
  );
}
