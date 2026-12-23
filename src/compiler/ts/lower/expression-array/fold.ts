import type { CallExpression, SourceFile } from 'typescript/ast';
import { isArrowFunction, isFunctionExpression, isIdentifier } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { fillArray, unrollMinMax, unrollZip } from '../../array-ops.js';
import { arrayTypeOfArguments } from '../../type-map.js';
import { constructorCallbackMessage, isValueConstructor } from '../constructors.js';
import { TS_CODES } from '../../codes.js';
import { namesLocalFunction } from '../local-functions.js';
import { captureArguments } from '../local-functions/captures.js';
import type { FunctionShape } from '../function-types.js';
import { liftWritten } from '../function-args.js';
import { typeArrayElement } from './element.js';
import { loopExtremum, moduleArrayOf } from './extremum-loop.js';
import { pushDiag } from '../push-diag.js';
import { namedCallee } from '../local-functions/named-callee.js';

export function lowerFill(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const typeArgs = node.typeArguments;
  if (!typeArgs || typeArgs.length < 2) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'fill<T, N>(v) needs type arguments.',
      TS_CODES.UNKNOWN_TYPE,
    );
    return undefined;
  }
  const mapped = arrayTypeOfArguments(typeArgs, sourceFile, diagnostics);
  if (!mapped || mapped.kind !== 'array' || mapped.size === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'fill<T, N>(v) needs a fixed N.',
      TS_CODES.UNKNOWN_TYPE,
    );
    return undefined;
  }
  if (node.arguments.length !== 1) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'fill<T, N>(v) expects 1 value.',
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const arg = node.arguments[0]!;
  const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics, mapped.elem);
  if (!lowered) return undefined;
  const v = typeArrayElement(arg, lowered, mapped.elem, mapped.size, 0, sourceFile, diagnostics);
  if (!v) return undefined;
  return fillArray(mapped.elem, mapped.size, v);
}

export function lowerArrayFold(
  name: string,
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'fallback' {
  if (name === 'min' || name === 'max') {
    if (node.arguments.length !== 1) return 'fallback';
  }
  const args: Expr[] = [];
  const predDecls: FuncDecl[] = [];
  let leading: Expr[] = [];
  for (const arg of node.arguments) {
    if (isArrowFunction(arg) || isFunctionExpression(arg)) {
      const shape = foldCallbackShape(name, args);
      if (shape !== undefined) {
        const decl = liftWritten(arg, shape, name, scope, sourceFile, diagnostics);
        if (decl === undefined) return undefined;
        const captured = captureArguments(decl, name, arg, sourceFile, scope, diagnostics);
        if (captured === undefined) return undefined;
        predDecls.push(decl);
        leading = captured;
        continue;
      }
    }
    if (isIdentifier(arg)) {
      const decl = namedCallee(arg, scope);
      const local = namesLocalFunction(arg);
      if (decl && !local && isValueConstructor(arg.text)) {
        pushDiag(
          diagnostics,
          sourceFile,
          arg,
          constructorCallbackMessage(arg.text, name),
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      if (decl) {
        const captured = captureArguments(decl, arg.text, arg, sourceFile, scope, diagnostics);
        if (captured === undefined) return undefined;
        if (!scope.calleeReady(decl, arg, sourceFile, diagnostics)) return undefined;
        predDecls.push(decl);
        leading = captured;
        continue;
      }
    }
    const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    args.push(lowered);
  }
  const first = args[0];
  const asArray = first && first.type.kind === 'array';
  if ((name === 'min' || name === 'max') && asArray && args.length === 1) {
    const loop = moduleArrayOf(first!, scope);
    const out = loop === undefined ? unrollMinMax(name, first!) : loopExtremum(name, loop, scope);
    if (typeof out === 'string') {
      pushDiag(diagnostics, sourceFile, node, out, TS_CODES.TYPE_MISMATCH);
      return undefined;
    }
    return out;
  }
  if (name === 'zip') {
    if (args.length !== 2 || predDecls.length !== 1) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'zip(xs, ys, fn) needs two arrays and a function.',
        TS_CODES.ARITY_MISMATCH,
      );
      return undefined;
    }
    const out = unrollZip(args[0]!, args[1]!, predDecls[0]!, leading);
    if (typeof out === 'string') {
      pushDiag(diagnostics, sourceFile, node, out, TS_CODES.TYPE_MISMATCH);
      return undefined;
    }
    return out;
  }
  return 'fallback';
}

function foldCallbackShape(name: string, arrays: readonly Expr[]): FunctionShape | undefined {
  const elem = (e: Expr | undefined): ShaderType | undefined =>
    e !== undefined && e.type.kind === 'array' ? e.type.elem : undefined;
  if (name === 'zip') {
    const a = elem(arrays[0]);
    const b = elem(arrays[1]);
    return a === undefined || b === undefined
      ? undefined
      : {
          params: [a, b],
          ret: undefined,
          text: `(a: ${authorTypeText(a)}, b: ${authorTypeText(b)}) => …`,
        };
  }
  return undefined;
}
