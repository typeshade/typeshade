import { forNoArgument, runningFirst } from '../sequence/moved.js';
import { userCallExpr } from './caller-decided.js';
import type { CallExpression, Expression, NewExpression, SourceFile } from 'typescript/ast';
import { isCallExpression, isIdentifier, isNewExpression } from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../optional.js';
import { builtinResultType } from '../../../core/builtins/resolve.js';
import { stageOf } from '../../../core/ir/nodes.js';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { f32T, f64T, type ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { reportIntLitRange, retargetIntLitCtx } from '../lit-coerce.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { functionContextOf, withoutValueArguments } from '../function-values/arguments.js';
import { isFunctionValue } from '../function-values/registry.js';
import { asType } from '../function-values/widen.js';
import { passedType, resultOf } from '../function-values/passed-keys.js';
import { refuseWithoutInstance } from './generic-without-instance.js';
import { captureArguments } from './local-functions/captures.js';
import { lowerReferenceArgument } from './references.js';
import { refuseCopiedPlaces } from '../function-values/copied-places.js';
import { isObjectType } from '../new-object.js';
import { calleesOf } from '../object-reference/callees.js';
import { referenceOf } from '../object-reference/written.js';
import { pushDiag } from './push-diag.js';
import { refuseOtherKeys } from './expression/key-operands.js';
import { TS_CODES } from '../codes.js';
import { calledShapeOf, declaresParamDefault, requiredParamCount } from './param-defaults.js';
import { defaultInScope, refuseHiddenReference } from './default-readers.js';
import { refuseUnsupportedDefault } from './local-default-reads.js';
import { absentLiteral, absentOf, isOptional, optionalInner } from '../optional.js';
import { holdsDoubles } from '../widen-to-double.js';
import { lowerOptionalInitializer, refuseOptionalUse } from './optional-values.js';
import { functionTypeOf, shapeOf } from './function-types.js';
import type { FunctionShape } from './function-types.js';
import {
  hoistedArguments,
  dropsRest,
  refuseShortRestCall,
  takenArguments,
  type ElasticShape,
} from './omitted-arguments.js';
import { lowerIntoPlace, readsCounterAs } from './counter-reading.js';
import {
  noteFilled,
  optionalForDefault,
  reachesDefault,
  type Filling,
  valueOrDefault,
  writtenDefault,
} from './optional-arguments.js';

const isCallOrNew = (node: Expression): node is CallExpression | NewExpression =>
  isCallExpression(node) || isNewExpression(node);

function wantsContext(value: Expr, want: ShaderType | undefined): boolean {
  return (
    want !== undefined &&
    isFunctionValue(value.type) &&
    isFunctionValue(optionalInner(want) ?? want) &&
    typeKey(value.type) !== typeKey(want)
  );
}

export function lowerUserCall(
  node: Expression,
  decl: FuncDecl,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  opts: {
    readonly leading?: readonly Expr[];
    readonly shown?: string;
    readonly lowered?: readonly Expr[];
    readonly written?: readonly Expression[];
    readonly shape?: ElasticShape;
  } = {},
): Expr | undefined {
  const leading = opts.leading ?? [];
  const shown = opts.shown ?? decl.name;
  const stage = stageOf(decl);
  if (stage !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" is a ${stage} entry point and cannot be called; the pipeline invokes it. ` +
        `Move the body into a plain function and call that from both.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (decl.kernel === true) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" is a kernel function, which host code calls and whose arrays are the call's ` +
        `storage, so no function can call it. Move what the two share into a plain function ` +
        `and call that from both.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (!scope.calleeReady(decl, node, sourceFile, diagnostics)) return undefined;
  const handed = opts.shape ?? handedShapeOf(node, scope, sourceFile) ?? calledShapeOf(decl);
  const takes = decl.params.length - leading.length;
  const all = opts.written ?? (isCallOrNew(node) ? (node.arguments ?? []) : []);
  if (
    opts.shape === undefined &&
    calledShapeOf(decl) !== undefined &&
    refuseShortRestCall(node, all.length, decl, leading.length, sourceFile, diagnostics)
  )
    return undefined;
  const hoisted =
    opts.lowered === undefined && dropsRest(handed, all.length) && all.length > takes
      ? hoistedArguments(
          all,
          takes,
          (i) => passedType(decl.params[leading.length + i]?.type, handed, i),
          shown,
          sourceFile,
          scope,
          diagnostics,
        )
      : null;
  if (hoisted === undefined) return undefined;
  const written = takenArguments(all, takes, handed);
  const given = hoisted ?? opts.lowered;
  const preLowered =
    given !== undefined && (hoisted !== null || dropsRest(handed, given.length))
      ? given.slice(0, takes)
      : given;
  const args: Expr[] = [...leading];
  const owner = scope.owner();
  const mayOmit = (at: number): boolean =>
    handed === undefined || handed.omittable?.[at - leading.length] === true;
  const filling = (arg: Expression, at: number): Filling => ({
    decl,
    index: at,
    arg,
    later: written.slice(at - leading.length + 1),
    shown,
    scope,
    sourceFile,
    diagnostics,
  });
  const orDefault = (value: Expr, arg: Expression, at: number): Expr | null | undefined =>
    (mayOmit(at) || isIdentifier(arg)) && reachesDefault(value, decl, at)
      ? valueOrDefault(value, filling(arg, at))
      : value;
  if (preLowered !== undefined) {
    if (
      refuseCopiedPlaces(
        decl,
        leading.length,
        preLowered,
        node,
        shown,
        sourceFile,
        scope,
        diagnostics,
      )
    )
      return undefined;
    for (const [i, value] of preLowered.entries()) {
      const want = decl.params[leading.length + i]?.type;
      if (refuseOtherKeys(value, written[i]!, want, sourceFile, diagnostics)) return undefined;
      const inner = optionalInner(want);
      const fitted =
        inner === undefined
          ? orDefault(value, written[i]!, leading.length + i)
          : asType(value, want!, { node: written[i]!, sourceFile, scope, diagnostics });
      if (!fitted) return undefined;
      args.push(fitted);
    }
  } else {
    for (const [i, arg] of written.entries()) {
      const at = leading.length + i;
      const param = decl.params[at];
      if (param?.mode === 'inout') {
        const place = lowerReferenceArgument(arg, param, shown, sourceFile, scope, diagnostics);
        if (!place) return undefined;
        args.push(place);
        continue;
      }
      const filled = mayOmit(at) ? writtenDefault(filling(arg, at), owner, node) : undefined;
      if (filled === null) return undefined;
      if (filled !== undefined) {
        args.push(filled);
        continue;
      }
      const lowered = lowerIntoPlace(
        arg,
        (mayOmit(at) || isIdentifier(arg)
          ? optionalForDefault(arg, decl, at, sourceFile, scope)
          : undefined) ?? passedType(param?.type, handed, i),
        sourceFile,
        scope,
        diagnostics,
      );
      if (!lowered) return undefined;
      const chosen = orDefault(lowered, arg, at);
      if (!chosen) return undefined;
      args.push(chosen);
    }
  }
  const supplied = args.length;
  let broken = false;
  // Implements: Rule 8.18
  for (let i = args.length; i < decl.params.length; i++) {
    if (refuseHiddenReference(decl, i, shown, node, sourceFile, scope, diagnostics))
      return undefined;
    const filled =
      defaultInScope(decl, i, scope) ??
      (handed?.omittable?.[i - leading.length] === true && isOptional(decl.params[i]!.type)
        ? absentOf(decl.params[i]!.type, optionalInner(decl.params[i]!.type)!, (n) =>
            scope.structByName(n),
          )
        : undefined);
    if (!filled) {
      broken = declaresParamDefault(decl, i);
      break;
    }
    args.push(forNoArgument(filled));
    if (owner) noteFilled(filled, owner, node);
  }
  if (broken) {
    for (let i = args.length; i < decl.params.length; i++)
      if (refuseUnsupportedDefault(decl, i, shown, sourceFile, diagnostics)) break;
    return undefined;
  }
  if (args.length !== decl.params.length) {
    const total = decl.params.length - leading.length;
    const required = requiredParamCount(decl, leading.length);
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      required === total
        ? `"${shown}" expects ${total} argument(s), got ${written.length}.`
        : `"${shown}" takes ${required} to ${total} argument(s), got ${written.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  for (let i = leading.length; i < supplied; i++) {
    const argNode = written[i - leading.length]!;
    const want = decl.params[i]!.type;
    args[i] = retargetIntLitCtx(args[i]!, argNode, want);
    args[i] = readonlyClassUpcast(args[i]!, want, argNode, scope, sourceFile);
    args[i] = reportIntLitRange(args[i]!, argNode, want, sourceFile, diagnostics) ?? args[i]!;
    if (!isOptional(want) && refuseOptionalUse(args[i], argNode, sourceFile, diagnostics))
      return undefined;
    if (typeKey(args[i]!.type) !== typeKey(decl.params[i]!.type)) {
      const got = args[i]!.type;
      const note = scope.inheritanceNote(want, got);
      const nth = `Argument ${i + 1 - leading.length} of "${shown}"`;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        note === '' && want.kind === 'struct' && got.kind === 'struct'
          ? `${nth} is ${authorTypeText(got)}, and "${shown}" takes ${authorTypeText(want)}. ` +
              `A struct is its own type whatever its fields, so pass a value of type ` +
              `${authorTypeText(want)}.`
          : `${nth} type mismatch.${note}`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  const call = resultOf(userCallExpr(decl, args, node, sourceFile), handed);
  const result = wrapHandedResult(call, node, scope, sourceFile, diagnostics);
  return result === undefined ? undefined : runningFirst(result, hoisted ?? []);
}

function wrapHandedResult(
  call: Expr,
  node: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const wanted = handedShapeOf(node, scope, sourceFile)?.ret;
  const settles = wanted && (isOptional(wanted) || isFunctionValue(wanted));
  return settles && typeKey(call.type) !== typeKey(wanted)
    ? asType(call, wanted, { node, sourceFile, scope, diagnostics })
    : call;
}

function handedShapeOf(
  node: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): FunctionShape | undefined {
  if (!isCallOrNew(node)) return undefined;
  const callee = node.expression;
  if (!isIdentifier(callee)) return undefined;
  const owner = scope.ownerNode();
  const param = owner?.parameters.find((p) => isIdentifier(p.name) && p.name.text === callee.text);
  const fnType = functionTypeOf(param?.type);
  if (fnType === undefined) return undefined;
  return shapeOf(fnType, sourceFile, []);
}

export function mathResultType(fn: string, args: readonly Expr[]): ShaderType {
  const fromTable = builtinResultType(
    fn,
    args.map((a) => a.type),
  );
  if (fromTable !== undefined) return fromTable;
  const first = args[0]!.type;
  if (fn === 'length' || fn === 'distance' || fn === 'dot' || fn === 'determinant') {
    return holdsDoubles(first) ? f64T : f32T;
  }
  if (fn === 'transpose' && first.kind === 'mat') {
    return { kind: 'mat', cols: first.rows, rows: first.cols, elem: first.elem };
  }
  return first;
}

export function lowerNamedGenericCall(
  node: CallExpression,
  name: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const emitted = scope.genericName(name);
  return emitted === undefined
    ? undefined
    : lowerGenericCall(node, emitted, name, sourceFile, scope, diagnostics);
}

export function lowerGenericCall(
  node: CallExpression,
  emitted: string,
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const functionParams = scope.functionParamsOf(emitted);
  const takesFunction = withoutValueArguments(functionParams, node, sourceFile, scope);
  const lowered: (Expr | undefined)[] = [];
  const written: Expression[] = [];
  const argTypes: (ShaderType | undefined)[] = [];
  for (const [i, arg] of node.arguments.entries()) {
    if (takesFunction.has(i)) {
      argTypes.push(undefined);
      continue;
    }
    const deferred = absentLiteral(arg) !== undefined;
    const mark = scope.hoistMark();
    const read = deferred
      ? undefined
      : (lowerOptionalInitializer(arg, sourceFile, scope) ??
        scope.lower.expression(
          arg,
          sourceFile,
          scope,
          diagnostics,
          functionContextOf(functionParams, i, sourceFile),
        ));
    if (!deferred && !read) return undefined;
    let one = read;
    const p = calleesOf(node)[0]?.parameters[i];
    if (read !== undefined && p !== undefined && isObjectType(read.type) && referenceOf(p)) {
      scope.takeHoisted(mark);
      const taken = { name: p.name.getText(), type: read.type, mode: 'inout' } as const;
      one = lowerReferenceArgument(arg, taken, shown, sourceFile, scope, diagnostics);
      if (one === undefined) return undefined;
    }
    lowered.push(one);
    written.push(arg);
    argTypes.push(one?.type);
  }
  const decl = scope.instantiateGeneric(emitted, node, argTypes, sourceFile, diagnostics);
  if (!decl) return refuseWithoutInstance(node, emitted, shown, sourceFile, scope, diagnostics);
  const leading = captureArguments(decl, shown, node, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  const values: Expr[] = [];
  for (const [i, value] of lowered.entries()) {
    const want = decl.params[leading.length + i]?.type;
    const one =
      value !== undefined && !wantsContext(value, want) && !readsCounterAs(want, written[i]!, scope)
        ? value
        : lowerIntoPlace(written[i]!, want, sourceFile, scope, diagnostics);
    if (one === undefined) return undefined;
    values.push(one);
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
    lowered: values,
    shown,
    ...(leading.length > 0 ? { leading } : {}),
    ...(takesFunction.size > 0 ? { written } : {}),
  });
}
