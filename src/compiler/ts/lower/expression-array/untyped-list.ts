import type { ArrayLiteralExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isOmittedExpression,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T, f64T, isF64 } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { retargetLit } from '../../numeric.js';
import { peeking } from '../peek.js';
import { isIntegerWrittenValue } from '../../integer-literal-tree.js';
import { commonFunctionTypeOf } from '../../function-values/common-type.js';
import { isFunctionValue } from '../../function-values/registry.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { TS_CODES } from '../../codes.js';
import { lowerArrayLiteral } from '../expression-array.js';
import { lowerListByUses } from './list-uses.js';
import { pushDiag } from '../push-diag.js';
import { markUntypedList } from '../../chosen-f32/declared.js';
import { isAssertion } from '../../syntax/wrapper.js';

export interface ListDeclaration {
  readonly said: string;
  readonly head: string;
  readonly at: Node;
}

export interface ListLowering {
  readonly sourceFile: SourceFile;
  readonly scope: LoweringScope;
  readonly diagnostics: TsCompilerDiagnostic[];
}

const NUMERIC_SCALARS = new Set(['f32', 'f64', 'i32', 'u32']);

export function untypedListOf(
  initializer: Expression,
  readonly: boolean,
): ArrayLiteralExpression | undefined {
  if (isArrayLiteralExpression(initializer)) return initializer;
  if (
    readonly &&
    isAssertion(initializer) &&
    isTypeReferenceNode(initializer.type) &&
    initializer.type.typeName.getText() === 'const' &&
    isArrayLiteralExpression(initializer.expression)
  ) {
    return initializer.expression;
  }
  return undefined;
}

export function lowerUntypedList(
  list: ArrayLiteralExpression,
  declared: ListDeclaration,
  { sourceFile, scope, diagnostics }: ListLowering,
): Expr | undefined {
  const refuse = (message: string): undefined => {
    pushDiag(diagnostics, sourceFile, declared.at, message, TS_CODES.UNKNOWN_TYPE);
    return undefined;
  };
  const count = list.elements.length;
  if (count === 0) {
    return refuse(
      `${declared.said} takes its type and its length from its list, and an empty list has ` +
        `neither: a shader array has at least one element. Write its elements.`,
    );
  }
  const found: (ShaderType | 'integer' | 'hole' | 'refused')[] = [];
  const read: (Expr | undefined)[] = [];
  for (const element of list.elements) {
    if (isOmittedExpression(element)) {
      found.push('hole');
      continue;
    }
    const value = peeking(scope, (unsaid) =>
      scope.lower.expression(element, sourceFile, scope, unsaid),
    );
    const type = value?.type;
    read.push(value);
    if (type === undefined) scope.lower.expression(element, sourceFile, scope, diagnostics);
    found.push(type === undefined ? 'refused' : isIntegerWrittenValue(element) ? 'integer' : type);
  }
  if (found.includes('refused')) return undefined;
  if (found.some((f) => typeof f !== 'string' && isF64(f))) {
    for (const [i, value] of read.entries()) {
      const element = list.elements[i]!;
      if (value !== undefined && isF64(retargetLit(value, element, f64T).type)) found[i] = f64T;
    }
  }
  const typedAt = found.findIndex((f) => typeof f !== 'string');
  const integerAt = found.indexOf('integer');
  if (typedAt < 0) {
    if (integerAt < 0)
      return lowerArrayLiteral(list, arrayOf(f32T, count), sourceFile, scope, diagnostics);
    return lowerListByUses(list, declared, { sourceFile, scope, diagnostics });
  }
  const typed = found.filter((f): f is ShaderType => typeof f !== 'string');
  const elem = commonFunctionTypeOf(typed) ?? typed[0]!;
  const elemText = authorTypeText(elem);
  const oddAt = isFunctionValue(elem)
    ? found.findIndex((f) => typeof f !== 'string' && commonFunctionTypeOf([elem, f]) === undefined)
    : found.findIndex((f) => typeof f !== 'string' && typeKey(f) !== typeKey(elem));
  const shared = `${declared.said} takes its type from its list, whose elements must share one type:`;
  if (oddAt >= 0) {
    const odd = authorTypeText(found[oddAt] as ShaderType);
    return refuse(
      `${shared} element ${String(typedAt)} is ${elemText} and element ${String(oddAt)} is ${odd}.`,
    );
  }
  if (integerAt >= 0) {
    const [first, second] =
      integerAt < typedAt
        ? [
            `element ${String(integerAt)} is an integer-written number`,
            `element ${String(typedAt)} is ${elemText}`,
          ]
        : [
            `element ${String(typedAt)} is ${elemText}`,
            `element ${String(integerAt)} is an integer-written number`,
          ];
    const remedy = NUMERIC_SCALARS.has(typeKey(elem))
      ? ` Declare the type: ${declared.head}: array<${elemText}, ${String(count)}> = [...].`
      : '';
    return refuse(`${shared} ${first} and ${second}.${remedy}`);
  }
  const made = lowerArrayLiteral(list, arrayOf(elem, count), sourceFile, scope, diagnostics);
  return made && markUntypedList(made, list.elements, scope);
}

function arrayOf(elem: ShaderType, size: number): ShaderType {
  return { kind: 'array', elem, size };
}
