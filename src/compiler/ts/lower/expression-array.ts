import { LANE_LETTERS } from '../../../core/ir/lanes.js';
import type {
  ArrayLiteralExpression,
  CallExpression,
  Expression,
  Node,
  SourceFile,
  SpreadElement,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isOmittedExpression,
  isPropertyAccessExpression,
  isSpreadElement,
} from 'typescript/ast/is';
import { peek } from './peek.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr } from '../../../core/ir/nodes.js';
import { f64T, isF64, type ShaderType } from '../../../core/ir/types.js';
import { retargetLit } from '../numeric.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { arrayTypeOfArguments } from '../type-map.js';
import { TS_CODES } from '../codes.js';
import { nameListSpread } from '../semantic.js';
import { isKeyBesideNumber } from '../key-flow.js';
import { typeArrayElement, zeroOfArrayElement } from './expression-array/element.js';
import { madeDeclarationAt } from './made-array/lower.js';
import { lowerGrown } from './made-array/grown.js';
import { pushDiag } from './push-diag.js';
import { markUntypedList } from '../chosen-f32/declared.js';

export function lowerArrayCtor(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const typeArgs = node.typeArguments;
  if (!typeArgs || typeArgs.length < 1) {
    return inferredArray(node, node.arguments, sourceFile, scope, diagnostics);
  }
  const mapped = arrayTypeOfArguments(typeArgs, sourceFile, diagnostics);
  if (!mapped || mapped.kind !== 'array') return undefined;
  const n = mapped.size;
  if (node.arguments.length === 0) {
    const written = node.getText(sourceFile);
    if (n === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${written} has no zero value: an array with no size lives only in a storage binding, ` +
          `which the host fills. Give it a size: ${written.replace(/\(\)$/, '').replace(/>$/, ', 4>()')}.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    const zero = zeroOfArrayElement(mapped, scope);
    if (!zero) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${written} has no zero-value form here: its element ${authorTypeText(mapped.elem)} has ` +
          `no zero literal on this path. Write the ${String(n)} elements out.`,
        TS_CODES.ARITY_MISMATCH,
      );
      return undefined;
    }
    return zero;
  }
  const args: Expr[] = [];
  for (const arg of node.arguments) {
    const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics, mapped.elem);
    if (!lowered) return undefined;
    const typed = typeArrayElement(
      arg,
      lowered,
      mapped.elem,
      n,
      args.length,
      sourceFile,
      diagnostics,
    );
    if (!typed) return undefined;
    args.push(typed);
  }
  if (n !== undefined && args.length !== n) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `array constructor expects ${n} element(s), got ${args.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  return { op: 'construct', type: mapped, args };
}

function inferredArray(
  node: Node,
  elements: readonly Expression[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (elements.length === 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'array() has no elements to infer from: the element type and the count come from them. ' +
        'Give it elements, or write both out with the values: array<f32, 4>(0., 0., 0., 0.).',
      TS_CODES.UNKNOWN_TYPE,
    );
    return undefined;
  }
  const args: Expr[] = [];
  for (const arg of elements) {
    const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    args.push(lowered);
  }
  if (args.some((a) => isF64(a.type))) {
    for (const [i, arg] of args.entries()) args[i] = retargetLit(arg, elements[i]!, f64T);
  }
  const elem = args[0]!.type;
  const odd = args.findIndex(
    (a) => typeKey(a.type) !== typeKey(elem) || isKeyBesideNumber(a.type, elem),
  );
  if (odd > 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      elements[odd]!,
      `array(...) infers one element type from its elements; element 0 is ${authorTypeText(elem)} ` +
        `and element ${odd} is ${authorTypeText(args[odd]!.type)}. Cast the odd one, or write the ` +
        `type out: array<${authorTypeText(elem)}, ${args.length}>(...).`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const type: ShaderType = { kind: 'array', elem, size: args.length };
  return markUntypedList({ op: 'construct', type, args }, elements, scope);
}

export function lowerInferredBindingArray(
  node: ArrayLiteralExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (refuseListSpread(node, sourceFile, scope, diagnostics)) return undefined;
  for (const element of node.elements) {
    if (isOmittedExpression(element)) {
      pushDiag(
        diagnostics,
        sourceFile,
        element,
        'An array literal element must be a value; a spread or a hole is not supported.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
  }
  return inferredArray(node, node.elements, sourceFile, scope, diagnostics);
}

export function lowerArrayLiteral(
  node: ArrayLiteralExpression,
  target: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (target.kind !== 'array') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `An array literal needs a declared array type, got ${authorTypeText(target)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (target.elem.kind === 'array') {
    // Why: ANGLE refuses an array of arrays in GLSL ES 3.00 ("supported in GLSL ES 3.10 and above
    // only") while Tint accepts the WGSL; both spellings fail the WebGL2 context.
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `array<${authorTypeText(target.elem)}, ${target.size ?? node.elements.length}> is an array of arrays, which the compiler does not flatten yet. Flatten it: one array<${authorTypeText(target.elem.elem)}, N> indexed by row * width + column.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (target.size === undefined) {
    const grown = node.elements.length === 0 ? madeDeclarationAt(node, scope) : undefined;
    if (grown !== undefined)
      return lowerGrown(grown, node, target, { sourceFile, scope, diagnostics });
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A list needs a fixed size to fill: write the size, e.g. array<${authorTypeText(target.elem)}, ${node.elements.length}>.`,
      TS_CODES.UNKNOWN_TYPE,
    );
    return undefined;
  }
  if (refuseListSpread(node, sourceFile, scope, diagnostics)) return undefined;
  for (const element of node.elements) {
    if (isOmittedExpression(element)) {
      pushDiag(
        diagnostics,
        sourceFile,
        element,
        'An array literal element must be a value; a spread or a hole is not supported.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
  }
  if (node.elements.length !== target.size) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `array<${authorTypeText(target.elem)}, ${target.size}> takes ${target.size} element(s), got ${node.elements.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const args: Expr[] = [];
  for (const [i, element] of node.elements.entries()) {
    if (isArrayLiteralExpression(element)) {
      pushDiag(
        diagnostics,
        sourceFile,
        element,
        `array<${authorTypeText(target.elem)}, ${target.size}> element ${i} must be ${authorTypeText(target.elem)}, and a list is not one.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    const lowered = scope.lower.expression(element, sourceFile, scope, diagnostics, target.elem);
    if (!lowered) return undefined;
    const typed = typeArrayElement(
      element,
      lowered,
      target.elem,
      target.size,
      i,
      sourceFile,
      diagnostics,
    );
    if (!typed) return undefined;
    args.push(typed);
  }
  return { op: 'construct', type: target, args };
}

export function refuseListSpread(
  node: ArrayLiteralExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const spreads = node.elements.filter(isSpreadElement);
  for (const spread of spreads) {
    nameListSpread(spread, spreadElements(spread, sourceFile, scope), sourceFile, diagnostics);
  }
  return spreads.length > 0;
}

function spreadElements(
  spread: SpreadElement,
  sourceFile: SourceFile,
  scope: LoweringScope,
): string | undefined {
  const operand = spread.expression;
  const type = peek(operand, sourceFile, scope)?.type;
  const written = operand.getText(sourceFile);
  const shown =
    isIdentifier(operand) ||
    isPropertyAccessExpression(operand) ||
    isElementAccessExpression(operand) ||
    isCallExpression(operand)
      ? written
      : `(${written})`;
  if (type?.kind === 'vec' || type?.kind === 'vec64') {
    return [...LANE_LETTERS]
      .slice(0, type.n)
      .map((c) => `${shown}.${c}`)
      .join(', ');
  }
  if (type?.kind !== 'array' || type.size === undefined) return undefined;
  const at = (i: number): string => `${shown}[${String(i)}]`;
  const n = type.size;
  const each =
    n <= 4
      ? Array.from({ length: n }, (_, i) => at(i)).join(', ')
      : `${at(0)}, ${at(1)}, …, ${at(n - 1)}`;
  const alone = isArrayLiteralExpression(spread.parent) && spread.parent.elements.length === 1;
  const values = type.elem.kind !== 'struct' && type.elem.kind !== 'array';
  return alone && values ? `${each}, or ${shown}.slice() for a copy of the whole array` : each;
}
