import type { CallExpression, NewExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { fillArray } from '../../array-ops.js';
import { isIntegerLiteralTree, retargetDeclaredIntLit } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { lowerCall } from '../expression-call.js';
import { lowerNew } from '../class-methods/construct.js';
import { push } from '../array-methods/push.js';
import { isNewObject } from '../../new-object.js';
import { isObjectType } from '../../object-type.js';
import {
  fillFormOf,
  fillValueUsed,
  fromFormOf,
  isFloat32ArrayNew,
  shortText,
  type FillForm,
} from './form.js';
import { lowerFrom, repeatedValue } from './from.js';
import { lowerMade, madeDeclarationAt } from '../made-array/lower.js';
import { constantLength, type Lowering } from './lowering.js';

export function lowerNewOrArray(
  node: NewExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const length = node.arguments?.length === 1 ? node.arguments[0] : undefined;
  if (!isFloat32ArrayNew(node) || length === undefined)
    return lowerNew(node, sourceFile, scope, diagnostics);
  const made = madeDeclarationAt(node, scope);
  if (made !== undefined)
    return lowerMade(made, node, length, undefined, { sourceFile, scope, diagnostics });
  const n = constantLength(node, length, { sourceFile, scope, diagnostics });
  return n === undefined ? undefined : fillArray(f32T, n, { op: 'lit', type: f32T, value: 0 });
}

export function lowerCallOrArray(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const at: Lowering = { sourceFile, scope, diagnostics };
  const fill = fillFormOf(node);
  if (fill !== undefined) return lowerNewFill(fill, at, contextual);
  if (fromFormOf(node) !== undefined) {
    const made = madeDeclarationAt(node, scope);
    return made === undefined
      ? lowerFrom(node, at)
      : lowerMade(made, node, undefined, undefined, at);
  }
  if (fillValueUsed(node, sourceFile, diagnostics)) return undefined;
  return lowerCall(node, sourceFile, scope, diagnostics);
}

function lowerNewFill(
  { call, made, length }: FillForm,
  at: Lowering,
  contextual: ShaderType | undefined,
): Expr | undefined {
  const { sourceFile, scope, diagnostics } = at;
  const shown = `new Array(${shortText(length)}).fill`;
  const args = call.arguments;
  if (args.length !== 1) {
    return push(
      diagnostics,
      sourceFile,
      args.length === 0 ? call : args[1]!,
      args.length === 0
        ? `"${shown}" takes the value to store.`
        : `"${shown}" takes one argument here, the value. The index to start or stop at is not ` +
            `taken in this version.`,
      TS_CODES.ARITY_MISMATCH,
    );
  }
  const madeHere = madeDeclarationAt(call, scope);
  if (madeHere !== undefined) return lowerMade(madeHere, call, length, args[0]!, at);
  const n = constantLength(made, length, at);
  if (n === undefined) return undefined;
  const arg = args[0]!;
  const want = contextual?.kind === 'array' ? contextual.elem : undefined;
  if (want === undefined && isIntegerLiteralTree(arg)) {
    const v = shortText(arg);
    return push(
      diagnostics,
      sourceFile,
      arg,
      `"${shortText(call)}" fills its array with an integer-written number, whose element type ` +
        `its uses will decide; that is not supported yet. Write the element's type: ` +
        `fill(f32(${v})), fill(i32(${v})) or fill(u32(${v})).`,
      TS_CODES.UNSUPPORTED,
    );
  }
  const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics, want);
  if (lowered === undefined) return undefined;
  const value = want === undefined ? lowered : retargetDeclaredIntLit(lowered, arg, want);
  const elem = want !== undefined && typeKey(value.type) === typeKey(want) ? want : value.type;
  if (elem.kind === 'void') {
    return push(
      diagnostics,
      sourceFile,
      arg,
      `"${shortText(arg)}" returns nothing, so "${shown}" has no value to store.`,
      TS_CODES.TYPE_MISMATCH,
    );
  }
  if (isObjectType(elem) && !isNewObject(arg, sourceFile)) {
    return push(
      diagnostics,
      sourceFile,
      call,
      `"${shortText(call)}" puts one object in every element, and the elements are then one ` +
        `object. One object under two names is not supported yet (change 0142, stage 3). Build ` +
        `each element in a loop.`,
      TS_CODES.UNSUPPORTED,
    );
  }
  return repeatedValue(elem, n, value, call, at);
}
