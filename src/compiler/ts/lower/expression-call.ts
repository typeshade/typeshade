// Implements: Rule 8.22 (docs/language-design.md; traced in reqs/).
import { isUndecidedRead } from '../use-inference.js';
import {
  isAbstractRead,
  peekingReads,
  refuseTwoReadings,
  twoReadingsOf,
  besideI32Readings,
} from '../abstract-const.js';
import ts from 'typescript';
import { statesType } from '../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import {
  boolT,
  f32T,
  f64T,
  i32T,
  isF64,
  u32T,
  vec2fT,
  vec2uT,
  vec3fT,
  vec3uT,
  vec4fT,
  vec4uT,
  voidT,
} from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import {
  MATH_MEMBER_NAMES,
  expectedArity,
  isCanonicalMathFn,
  resolveMathConst,
  resolveMathExpand,
  resolveMathFn,
} from '../math-alias.js';
import { mathBindingOf } from '../math-binding.js';
import { SCALAR_CAST, literalPeerType } from '../numeric.js';
import { REMOVED_FOLDS, removedCallSentence, removedFoldSentence } from '../removed-names.js';
import {
  isIntegerLiteralTree,
  isKindlessBitwise,
  retargetIntLit,
  retargetIntLitCtx,
  reportIntLitRange,
  retargetDeclaredIntLit,
  pendingKindlessRefusal,
  readingsOf,
} from '../lit-coerce.js';
import { spanOf } from '../span.js';
import { internalOpOf, lowerInternalOp } from '../internal-ops.js';
import { refuseOptionalCall, refuseOptionalUse } from './optional-values.js';
import { JS_ARRAY_METHODS } from './expression-prop/js-array-methods.js';
import { lowerAtomicCall } from './atomics.js';
import { lowerCollectionCall } from './collections.js';
import { lowerWorkgroupUniformLoad } from './barriers.js';
import { lowerSubgroupCall } from './subgroups.js';
import { lowerClassCall } from './class-methods.js';
import { MAT_CTOR, VEC_CTOR, isValueConstructor, type VecCtorElem } from './constructors.js';
import { isArrayMethod, lowerArrayMethod, otherArrayMethod } from './array-methods.js';
import { refusesReadonlyMutatorCall } from './readonly-promise.js';
import { arraySuffix } from './expression-call/array-suffix.js';
import {
  isAtomicIntrinsic,
  isBarrierIntrinsic,
  PACKED_4X8_IDS,
  SUBGROUP_INTRINSICS,
} from '../../../core/intrinsics.js';
import { divergentIntegerId } from '../../../core/ir/divergent-int.js';
import { lowerArrayCtor, lowerArrayFold, lowerFill } from './expression-array.js';
import {
  lowerExpandCall,
  lowerRandomCall,
  lowerScalarCastCall,
  lowerGenericCall,
  lowerUserCall,
  mathResultType,
} from './expression-misc.js';
import { captureArguments, declaresFunction } from './local-functions.js';
import { declarationOf, functionAround } from './closures.js';
import { TS_CODES } from '../codes.js';
import { unknownNameSentence } from '../unknown-names.js';
import { checkMathArgs, mathTakesElem } from './math-args.js';
import { crossedClampBounds } from '../loop-bound.js';
import { refuseConstCall } from './const-call.js';
import { parseSwizzle } from '../swizzle.js';
import { stageCallRefusalAt } from '../stage-call.js';
import { unknownNameAlreadyReported } from '../refused-names.js';
import { markOrderedSelect } from '../sequence/ordered-select.js';
import { isConsoleMethod } from '../../../core/console.js';
import { lowerGatherCall } from './expression-call/gather.js';
import { lowerStorageTextureCall, lowerDepthTextureCall } from './expression-call/storage-depth.js';
import { BIT_CALLS, TEXTURE_CALLS, BIT_BUILTINS, PACKED_DOTS } from '../builtin-names.js';
import { unknownFunctionSentence, numberPredicateSentence } from '../unknown-sentences.js';
import { pushDiag } from './push-diag.js';
import { vecArg, floatArg, intArg, arity, dimsArgs } from './expression-call/args.js';
import { lowerMultisampledCall } from './expression-call/multisampled.js';

const TYPE_ARG_ELEM: Readonly<Record<string, VecCtorElem>> = {
  f32: 'f32',
  i32: 'i32',
  u32: 'u32',
  f64: 'f64',
  bool: 'bool',
};

const SHORT_SUFFIX: Readonly<Record<string, string>> = {
  f32: 'f',
  i32: 'i',
  u32: 'u',
  f64: 'f64',
  bool: 'b',
};

function ctorZero(elem: VecCtorElem): Expr | undefined {
  const t = elem === 'f32' ? f32T : elem === 'i32' ? i32T : elem === 'u32' ? u32T : undefined;
  if (t) return { op: 'lit', type: t, value: 0 };
  return elem === 'bool' ? { op: 'lit', type: boolT, value: false } : undefined;
}
function vectorMethodMessage(
  node: ts.CallExpression,
  callee: ts.PropertyAccessExpression,
  recv: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): string {
  const v = callee.expression.getText(sourceFile);
  const method = callee.name.text;
  const vector = authorTypeText(recv.type);
  const head = `${vector} has no method "${method}"`;
  const only = node.arguments.length === 1 ? node.arguments[0] : undefined;
  if (method === 'swizzle' && only !== undefined && ts.isStringLiteral(only)) {
    if (parseSwizzle(recv.type, only.text).ok) {
      return `${head}: a swizzle is written as a member, ${v}.${only.text}.`;
    }
  }
  const texts = node.arguments.map((a) => a.getText(sourceFile));
  const call = (args: readonly string[]): string =>
    `${head}: call the builtin, ${method}(${[v, ...args].join(', ')}).`;
  if ((method === 'any' || method === 'all') && node.arguments.length === 0) {
    if (recv.type.kind === 'vec' && recv.type.elem === 'bool') return call([]);
  } else if (isCanonicalMathFn(method) && SCALAR_CAST[method] === undefined) {
    const scratch: TsCompilerDiagnostic[] = [];
    const args = peekingReads(() =>
      node.arguments.map((a) => scope.lower.expression(a, sourceFile, scope, scratch)),
    );
    const takes = (list: Expr[]): boolean =>
      (expectedArity(method) ?? list.length) === list.length &&
      checkMathArgs(method, method, list, node, sourceFile, []);
    if (args.every((a): a is Expr => a !== undefined)) {
      if (takes([recv, ...args])) return call(texts);
      const elem = recv.type.kind === 'vec' ? recv.type.elem : undefined;
      const splat = (a: Expr): boolean => a.type.kind === 'scalar' && a.type.scalar === elem;
      if (
        args.some(splat) &&
        takes([recv, ...args.map((a) => (splat(a) ? { ...a, type: recv.type } : a))])
      ) {
        return call(args.map((a, i) => (splat(a) ? `${vector}(${texts[i]!})` : texts[i]!)));
      }
    }
  }
  return `${head}: a vector's members are its components, ${v}.x or ${v}.xy.`;
}

const READINGS_SENSITIVE: ReadonlySet<string> = new Set(['min', 'max', 'clamp', 'abs', 'sign']);

function isTypedU32(e: Expr): boolean {
  return typeKey(e.type) === 'u32' && !isKindlessBitwise(e) && e.op !== 'lit';
}

export function lowerCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const callee = node.expression;
  if (refuseOptionalCall(node, sourceFile, diagnostics)) return undefined;
  let intrinsicId: string | undefined;
  let viaMath = false;
  let ctor: { n: 2 | 3 | 4; elem: VecCtorElem } | undefined;
  let ctorName = '';

  const mathBinding = ts.isIdentifier(callee) ? mathBindingOf(callee) : undefined;
  const refuseVectorArgs = (args: readonly Expr[], member: string, fixId = member): boolean => {
    const vector = args.find(
      (a) => a.type.kind === 'vec' || a.type.kind === 'vec64' || a.type.kind === 'mat',
    );
    if (vector === undefined) return false;
    const builtin = fixId !== 'pow' && resolveMathFn(fixId) === fixId ? fixId : undefined;
    if (mathBinding !== undefined && ts.isIdentifier(callee)) {
      const written = callee.text;
      const fix =
        builtin === undefined
          ? ''
          : written === member
            ? `; leave ${member} out of the pattern to call the builtin, which takes a vector`
            : `; call the builtin ${member}, which takes a vector`;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${written}" here is Math.${member}, which takes a scalar${fix}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return true;
    }
    const texts = node.arguments.map((a) => a.getText(sourceFile));
    const shown = authorTypeText(vector.type);
    const fix =
      fixId === 'pow' && texts.length === 2
        ? `; for a ${shown} write ${texts[0]!} ** ${texts[1]!}`
        : builtin === undefined
          ? ''
          : `; for a ${shown} write ${builtin}(${texts.join(', ')})`;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Math.${member} takes a number${fix}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return true;
  };
  const takeMathMember = (
    jsName: string,
    at: ts.Node,
  ): 'intrinsic' | { readonly result: Expr | undefined } => {
    if (resolveMathConst(jsName) !== undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"Math.${jsName}" is a constant, not a function.`,
        TS_CODES.UNSUPPORTED,
      );
      return { result: undefined };
    }
    if (jsName === 'random')
      return { result: lowerRandomCall(node, sourceFile, scope, diagnostics) };
    if (resolveMathExpand(jsName)) {
      return {
        result: lowerExpandCall(jsName, node, sourceFile, scope, diagnostics, (args) =>
          refuseVectorArgs(args, jsName),
        ),
      };
    }
    intrinsicId = resolveMathFn(jsName);
    if (!intrinsicId) {
      pushDiag(
        diagnostics,
        sourceFile,
        at,
        unknownNameSentence(`"Math.${jsName}(...)" is not a TypeShade Math alias.`, jsName, [
          MATH_MEMBER_NAMES,
        ]),
        TS_CODES.UNKNOWN_NAME,
      );
      return { result: undefined };
    }
    return 'intrinsic';
  };

  if (ts.isPropertyAccessExpression(callee)) {
    const obj = callee.expression;
    if (ts.isIdentifier(obj) && obj.text === 'console') {
      const method = callee.name.text;
      if (!isConsoleMethod(method)) {
        pushDiag(
          diagnostics,
          sourceFile,
          callee.name,
          `console.${method}() is not supported in TypeShade yet. Use log, info, debug, warn, error, or table.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      if (method === 'table') {
        const [data, ...rest] = node.arguments;
        if (rest.length > 0) {
          pushDiag(
            diagnostics,
            sourceFile,
            rest[0]!,
            'console.table() takes one value, the data to show. Select the columns in the ' +
              'shader, into a smaller struct, or filter the table on the host.',
            TS_CODES.UNSUPPORTED,
          );
          return undefined;
        }
        if (
          data === undefined ||
          ts.isStringLiteral(data) ||
          ts.isNoSubstitutionTemplateLiteral(data)
        ) {
          pushDiag(
            diagnostics,
            sourceFile,
            data ?? node,
            'console.table() takes one value, the data to show: an array, a struct, a vector, ' +
              'a matrix or a scalar. Text goes in a console.log() beside it.',
            TS_CODES.UNSUPPORTED,
          );
          return undefined;
        }
      }
      const args: Expr[] = [];
      const labels: (string | number)[] = [];
      let labelled = false;
      for (const arg of node.arguments) {
        if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
          labels.push(arg.text);
          labelled = true;
          continue;
        }
        if (ts.isTemplateExpression(arg)) return undefined;
        const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics);
        if (!lowered) return undefined;
        labels.push(args.length);
        args.push(lowered);
      }
      return {
        op: 'call',
        type: voidT,
        fn: `console.${method}`,
        args,
        ...(labelled ? { labels } : {}),
        span: spanOf(sourceFile, node),
      };
    }
    if (ts.isIdentifier(obj) && obj.text === 'Number' && declarationOf(obj) === undefined) {
      const sentence = numberPredicateSentence(callee.name.text, `Number.${callee.name.text}`);
      if (sentence !== undefined) {
        pushDiag(diagnostics, sourceFile, obj, sentence, TS_CODES.UNKNOWN_NAME);
        return undefined;
      }
    }
    if (ts.isIdentifier(obj) && obj.text === 'Math') {
      viaMath = true;
      const taken = takeMathMember(callee.name.text, callee.name);
      if (taken !== 'intrinsic') return taken.result;
    } else {
      const seen: { recv?: Expr } = {};
      const viaClass = lowerClassCall(node, callee, sourceFile, scope, diagnostics, seen);
      if (viaClass !== 'not-a-class-call') return viaClass;
      if (refusesReadonlyMutatorCall(node, callee, sourceFile, scope, diagnostics))
        return undefined;
      if (
        callee.name.text === 'slice' &&
        node.arguments.length === 0 &&
        seen.recv?.type.kind === 'array' &&
        seen.recv.type.size !== undefined
      ) {
        const elem = seen.recv.type.elem;
        if (elem.kind === 'struct' || elem.kind === 'array') {
          pushDiag(
            diagnostics,
            sourceFile,
            node,
            `"${callee.expression.getText(sourceFile)}.slice()" gives a new array of the same ` +
              `objects, each one shared with "${callee.expression.getText(sourceFile)}". Sharing ` +
              `the elements of two arrays is not supported yet (change 0142, stage 3). To copy ` +
              `each element, build the new array in a loop.`,
            TS_CODES.UNSUPPORTED,
          );
          return undefined;
        }
        return seen.recv;
      }
      if (isArrayMethod(callee.name.text) && seen.recv !== undefined) {
        return lowerArrayMethod(node, callee, seen.recv, sourceFile, scope, diagnostics);
      }
      if (seen.recv !== undefined) {
        const viaCollection = lowerCollectionCall(
          node,
          callee,
          seen.recv,
          sourceFile,
          scope,
          diagnostics,
        );
        if (viaCollection !== 'not-a-collection') return viaCollection;
      }
      if (
        callee.name.text === 'push' &&
        seen.recv?.op === 'param' &&
        seen.recv.type.kind === 'array' &&
        seen.recv.type.size === undefined &&
        scope.inLoop() &&
        node.arguments.length === 1
      ) {
        const elem = seen.recv.type.elem;
        const arg = node.arguments[0]!;
        const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics, elem);
        if (lowered === undefined) return undefined;
        const value = retargetDeclaredIntLit(lowered, arg, elem);
        if (typeKey(value.type) !== typeKey(elem)) {
          pushDiag(
            diagnostics,
            sourceFile,
            arg,
            `"${callee.expression.getText(sourceFile)}.push" appends a ${authorTypeText(elem)}; got a ${authorTypeText(value.type)}.`,
            TS_CODES.TYPE_MISMATCH,
          );
          return undefined;
        }
        return { op: 'call', type: u32T, fn: 'push', args: [seen.recv, value] };
      }
      if (JS_ARRAY_METHODS.has(callee.name.text) && seen.recv?.type.kind === 'array') {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          otherArrayMethod(callee.name.text),
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      if (seen.recv?.type.kind === 'vec' || seen.recv?.type.kind === 'vec64') {
        pushDiag(
          diagnostics,
          sourceFile,
          callee.name,
          vectorMethodMessage(node, callee, seen.recv, sourceFile, scope),
          TS_CODES.UNKNOWN_NAME,
        );
        return undefined;
      }
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'Method calls are not supported here: a method belongs to a class the file declares ' +
          '(#86); anything else is a free function.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
  } else if (ts.isIdentifier(callee) && mathBinding !== undefined) {
    viaMath = true;
    const taken = takeMathMember(mathBinding.member, callee);
    if (taken !== 'intrinsic') return taken.result;
  } else if (ts.isIdentifier(callee)) {
    const name = callee.text;
    const declared = declarationOf(callee);
    const local =
      declared !== undefined &&
      functionAround(declared) !== undefined &&
      declaresFunction(declared) &&
      scope.localFunctions()?.has(name) === true
        ? scope.resolveCallee(name)
        : undefined;
    if (local === undefined && declared !== undefined && scope.declarationRefused(name)) {
      return undefined;
    }
    if (
      local === undefined &&
      declared !== undefined &&
      functionAround(declared) !== undefined &&
      declaresFunction(declared) &&
      scope.localFunctions()?.has(name) === true &&
      scope.isGenericFunction(name)
    ) {
      return lowerGenericCall(node, name, name, sourceFile, scope, diagnostics);
    }
    if (local !== undefined) {
      const leading = captureArguments(local, name, node, sourceFile, scope, diagnostics);
      if (leading === undefined) return undefined;
      return lowerUserCall(node, local, sourceFile, scope, diagnostics, { leading, shown: name });
    }
    if (name === 'array') return lowerArrayCtor(node, sourceFile, scope, diagnostics);
    if (!isValueConstructor(name)) {
      const decl = scope.resolveFileCallee(name);
      if (decl) {
        const leading = captureArguments(decl, name, node, sourceFile, scope, diagnostics);
        if (leading === undefined) return undefined;
        return lowerUserCall(node, decl, sourceFile, scope, diagnostics, { leading, shown: name });
      }
      if (scope.isFileGenericFunction(name)) {
        return lowerGenericCall(node, name, name, sourceFile, scope, diagnostics);
      }
    }
    const removed = removedCallSentence(name);
    if (removed !== undefined) {
      pushDiag(diagnostics, sourceFile, callee, removed, TS_CODES.UNKNOWN_FN);
      for (const arg of node.arguments) {
        if (isFunctionArgument(arg, scope) || ts.isStringLiteralLike(arg)) continue;
        scope.lower.expression(arg, sourceFile, scope, diagnostics);
      }
      return undefined;
    }
    if (name === 'fill') return lowerFill(node, sourceFile, scope, diagnostics);
    if (name === 'any' || name === 'all') {
      if (node.arguments.length !== 1) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          removedFoldSentence(name, node.arguments.length),
          TS_CODES.ARITY_MISMATCH,
        );
        return undefined;
      }
      return lowerBoolReduce(name, node, sourceFile, scope, diagnostics);
    }
    if (name === 'min' || name === 'max' || name === 'zip') {
      const folded = lowerArrayFold(name, node, sourceFile, scope, diagnostics);
      if (folded !== 'fallback') return folded;
    }
    if (name === 'select') return lowerSelectCall(node, sourceFile, scope, diagnostics);
    if (name === 'structuredClone') {
      return lowerStructuredClone(node, sourceFile, scope, diagnostics);
    }
    if (isAtomicIntrinsic(name)) return lowerAtomicCall(name, node, sourceFile, scope, diagnostics);
    if (isBarrierIntrinsic(name)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${name}() is a statement with no value; write it on its own line.`,
        TS_CODES.BARRIER_PLACEMENT,
      );
      return undefined;
    }
    if (name === 'workgroupUniformLoad') {
      const loaded: Expr[] = [];
      for (const a of node.arguments) {
        const lowered = scope.lower.expression(a, sourceFile, scope, diagnostics);
        if (!lowered) return undefined;
        loaded.push(lowered);
      }
      return lowerWorkgroupUniformLoad(loaded, node, sourceFile, scope, diagnostics);
    }
    if (SCALAR_CAST[name]) return lowerScalarCastCall(name, node, sourceFile, scope, diagnostics);
    const matCtor = MAT_CTOR[name];
    if (matCtor !== undefined) {
      return lowerMatrixCtor(matCtor, node, sourceFile, scope, diagnostics);
    }
    ctor = VEC_CTOR[name];
    ctorName = name;
    if (!ctor) {
      const internalOp = internalOpOf(name);
      if (internalOp !== undefined) {
        const lowered: Expr[] = [];
        for (const a of node.arguments) {
          const arg = scope.lower.expression(a, sourceFile, scope, diagnostics);
          if (!arg) return undefined;
          lowered.push(arg);
        }
        return lowerInternalOp(name, internalOp, lowered, node, sourceFile, diagnostics);
      }
      if (name === 'random') return lowerRandomCall(node, sourceFile, scope, diagnostics);
      if (
        name === 'mod' ||
        TEXTURE_CALLS.has(name) ||
        BIT_CALLS.has(name) ||
        SUBGROUP_INTRINSICS.has(name) ||
        isCanonicalMathFn(name)
      )
        intrinsicId = name;
      else {
        const decl = scope.resolveCallee(name);
        if (decl) {
          const leading = captureArguments(decl, name, node, sourceFile, scope, diagnostics);
          if (leading === undefined) return undefined;
          return lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
            leading,
            shown: name,
          });
        }
        if (scope.isGenericFunction(name)) {
          return lowerGenericCall(node, name, name, sourceFile, scope, diagnostics);
        }
      }
    }
  }

  if (ts.isIdentifier(callee) && ctor === undefined && intrinsicId === undefined) {
    if (scope.declarationRefused(callee.text)) return undefined;
    const stageCall = stageCallRefusalAt(callee, sourceFile);
    if (stageCall !== undefined) {
      pushDiag(diagnostics, sourceFile, callee, stageCall, TS_CODES.ATTRIBUTE_NAME);
      return undefined;
    }
    if (!unknownNameAlreadyReported(callee, callee.text, sourceFile, diagnostics))
      pushDiag(
        diagnostics,
        sourceFile,
        callee,
        unknownFunctionSentence(callee),
        TS_CODES.UNKNOWN_FN,
      );
    for (const arg of node.arguments) {
      if (isFunctionArgument(arg, scope) || ts.isStringLiteralLike(arg)) continue;
      scope.lower.expression(arg, sourceFile, scope, diagnostics);
    }
    return undefined;
  }

  const args: Expr[] = [];
  for (const arg of node.arguments) {
    const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    if (refuseOptionalUse(lowered, arg, sourceFile, diagnostics)) return undefined;
    args.push(lowered);
  }
  if (
    ts.isIdentifier(callee) &&
    ctor === undefined &&
    READINGS_SENSITIVE.has(callee.text) &&
    scope.resolveCallee(callee.text) === undefined
  ) {
    const peers = args.map((a, i) =>
      readingsOf(a, (n) => scope.resolveIr(n)) === undefined &&
      twoReadingsOf(node.arguments[i]!) === undefined &&
      (a.op !== 'lit' || statesType(node.arguments[i]!)) &&
      !isAbstractRead(node.arguments[i]!) &&
      !isKindlessBitwise(a)
        ? typeKey(a.type)
        : undefined,
    );
    const held = (a: Expr, i: number) =>
      (a.op === 'varref' ? readingsOf(a, (n) => scope.resolveIr(n)) : undefined) ??
      besideI32Readings(node.arguments[i]!, callee.text);
    const i =
      peers.includes('i32') && !peers.includes('f32') ? args.findIndex((a, j) => held(a, j)) : -1;
    if (i >= 0) {
      refuseTwoReadings(sourceFile, diagnostics, {
        node: node.arguments[i]!,
        operation: node,
        operator: callee.text,
        readings: held(args[i]!, i)!,
        peer: 'i32',
        target: false,
      });
      return undefined;
    }
    if (!peers.includes('i32') && !peers.includes('f32')) {
      for (let i = 0; i < args.length; i++) {
        const arg = node.arguments[i]!;
        const readings = readingsOf(args[i]!, (n) => scope.resolveIr(n)) ?? twoReadingsOf(arg);
        if (readings === undefined || pendingKindlessRefusal(args[i]!) !== undefined) continue;
        refuseTwoReadings(sourceFile, diagnostics, {
          node: arg,
          operation: node,
          operator: callee.text,
          readings,
          ...(peers.includes('u32') && args.some((a, j) => j !== i && isTypedU32(a))
            ? { peer: 'u32' as const }
            : {}),
          target: false,
        });
        return undefined;
      }
    }
  }

  if (ctor !== undefined) {
    const written = node.typeArguments?.[0]?.getText(sourceFile);
    if (written !== undefined) {
      const named = TYPE_ARG_ELEM[written];
      if (named === undefined) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `vec${ctor.n}<${written}> is not a vector element type; write vec${ctor.n}<f32>, ` +
            `<i32>, <u32> or <bool>, or the short form vec${ctor.n}${SHORT_SUFFIX[ctor.elem] ?? ''}.`,
          TS_CODES.UNKNOWN_TYPE,
        );
        return undefined;
      }
      if (!/^vec[234]$/.test(ctorName) && named !== ctor.elem) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${ctorName}<${written}> names two element types; ${ctorName} is already ` +
            `${ctor.elem}. Write vec${ctor.n}<${written}> or ${ctorName}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      if (args.some((a) => a.type.kind === 'vec' || a.type.kind === 'vec64')) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `vec${ctor.n}<${written}> takes scalar components; to build one from a vector, ` +
            `write the short name: vec${ctor.n}${SHORT_SUFFIX[named] ?? ''}(...).`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      ctor = { n: ctor.n, elem: named };
    }
    const vc: { readonly n: 2 | 3 | 4; readonly elem: VecCtorElem } = ctor;
    const spelled = written === undefined ? ctorName : `${ctorName}<${written}>`;
    if (node.arguments.length === 0) {
      const zero = ctorZero(vc.elem);
      if (!zero) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${spelled}() has no zero-value form; write vec${vc.n}f64(f64(0.)).`,
          TS_CODES.ARITY_MISMATCH,
        );
        return undefined;
      }
      return {
        op: 'construct',
        type: vectorCtorType(vc.n, vc.elem),
        args: Array.from({ length: vc.n }, () => zero),
      };
    }
    const elem = ctorElemType(vc.elem);
    if (elem) {
      for (let i = 0; i < args.length; i++) {
        args[i] = retargetIntLitCtx(args[i]!, node.arguments[i]!, elem);
        args[i] =
          reportIntLitRange(args[i]!, node.arguments[i]!, elem, sourceFile, diagnostics) ??
          args[i]!;
      }
    }
    if (args.length === 1 && isVectorCtorScalar(args[0]!.type, vc.elem)) {
      return { op: 'construct', type: vectorCtorType(vc.n, vc.elem), args: [args[0]!] };
    }
    if (vc.elem === 'f64' && args.length === 1 && isVectorCtorScalar(args[0]!.type, 'f32')) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${spelled} splats an f64; got f32. Widen the scalar first: vec${vc.n}f64(f64(x)).`,
        TS_CODES.ARITY_MISMATCH,
      );
      return undefined;
    }
    if (args.length === 1 && isConvertibleVector(args[0]!.type, vc)) {
      return { op: 'construct', type: vectorCtorType(vc.n, vc.elem), args };
    }
    const from = args[0];
    if (args.length === 1 && from !== undefined && from.type.kind === 'vec64') {
      if (ctor.elem === 'f32' && from.type.n === ctor.n) {
        return {
          op: 'construct',
          type: vectorCtorType(ctor.n, 'f32'),
          args: Array.from({ length: ctor.n }, (_, i): Expr => ({
            op: 'call',
            type: f32T,
            fn: 'f32',
            args: [{ op: 'member', type: f64T, base: from, field: 'xyzw'[i]! }],
          })),
        };
      }
      if (ctor.elem !== 'f64') {
        const written = node.expression.getText(sourceFile);
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${written}(${authorTypeText(from.type)}) — an emulated-double vector narrows to f32 lane ` +
            `by lane and to nothing else; write vec${from.type.n}(v)` +
            (ctor.elem === 'f32'
              ? ' of its own width.'
              : ` and cast that, e.g. ${written}(vec${from.type.n}(v)).`),
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
    }
    const ctorArgs = vc.elem === 'f64' ? flattenF64VectorArgs(args) : args;
    if (vectorComponentCount(ctorArgs) !== vc.n) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        'Vector constructor component count mismatch.',
        TS_CODES.ARITY_MISMATCH,
      );
      return undefined;
    }
    const badArg = ctorArgs.find((arg) => !isVectorCtorArg(arg.type, vc.elem));
    if (badArg) {
      const widens =
        vc.elem === 'f64' &&
        ctorArgs.every(
          (arg) => isVectorCtorArg(arg.type, 'f64') || isVectorCtorScalar(arg.type, 'f32'),
        );
      const widened = 'xyzw'
        .slice(0, vc.n)
        .split('')
        .map((c) => `f64(${c})`)
        .join(', ');
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        widens
          ? `${spelled} takes f64 components; got f32. ` +
              `Widen each f32 component first, e.g. vec${vc.n}f64(${widened}).`
          : `Vector constructor element type mismatch: expected ${vc.elem}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return { op: 'construct', type: vectorCtorType(vc.n, vc.elem), args: ctorArgs };
  }

  if (intrinsicId !== undefined && TEXTURE_CALLS.has(intrinsicId)) {
    return lowerTextureCall(intrinsicId, args, node, sourceFile, scope, diagnostics);
  }
  if (intrinsicId !== undefined && BIT_CALLS.has(intrinsicId)) {
    return lowerBitBuiltinCall(intrinsicId, args, node, sourceFile, diagnostics);
  }
  if (intrinsicId !== undefined && SUBGROUP_INTRINSICS.has(intrinsicId)) {
    return lowerSubgroupCall(intrinsicId, args, node, sourceFile, diagnostics);
  }
  if (!intrinsicId) {
    pushDiag(
      diagnostics,
      sourceFile,
      callee,
      `Unknown function "${callee.getText(sourceFile)}". Declare it in this file, or import it ` +
        `from another shader module.`,
      TS_CODES.UNKNOWN_FN,
    );
    return undefined;
  }
  if (intrinsicId === 'atan' && args.length === 2) intrinsicId = 'atan2';
  else if (intrinsicId === 'atan' && args.length !== 1) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${viaMath ? 'Math.' : ''}atan expects 1 argument, or 2 for atan(y, x), got ${args.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  retargetIntrinsicLiterals(args, node, intrinsicId);
  const arity = expectedArity(intrinsicId) ?? (intrinsicId === 'mod' ? 2 : undefined);
  if (arity !== undefined && args.length !== arity) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${viaMath ? 'Math.' : ''}${intrinsicId} expects ${arity} argument(s), got ${args.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  if (args.length === 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Call "${intrinsicId}" needs at least one argument.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const display = `${viaMath ? 'Math.' : ''}${intrinsicId === 'atan2' ? 'atan' : intrinsicId}`;
  if (viaMath) {
    const member = ts.isPropertyAccessExpression(callee) ? callee.name.text : mathBinding!.member;
    if (refuseVectorArgs(args, member, intrinsicId)) return undefined;
  }
  if (!checkMathArgs(intrinsicId, display, args, node, sourceFile, diagnostics)) return undefined;
  if (intrinsicId === 'clamp' && args.length === 3) {
    const crossed = crossedClampBounds(args[1]!, args[2]!, scope);
    if (crossed !== undefined) {
      const [e, low, high] = node.arguments.map((a) => a.getText(sourceFile)) as [
        string,
        string,
        string,
      ];
      const pair =
        Number(low) === crossed.low && Number(high) === crossed.high
          ? `the low bound ${low} is above the high bound ${high}`
          : `${args[1]!.type.kind === 'vec' ? `in .${'xyzw'[crossed.index]!}, ` : ''}the low ` +
            `bound "${low}" is ${String(crossed.low)} and the high bound "${high}" is ` +
            `${String(crossed.high)}`;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Crossed clamp bounds: ${pair} on every invocation. WGSL refuses the pair when both are ` +
          `constant, and GLSL ES 3.00 leaves the result undefined. Swap them, or write ` +
          `min(max(${e}, ${low}), ${high}) for the answer a crossed pair gives.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  const loweredArgs = broadcastComponentwiseScalar(intrinsicId, args);
  const type = mathResultType(intrinsicId, loweredArgs);
  const call: Expr & { op: 'call' } = {
    op: 'call',
    type,
    fn: divergentIntegerId(intrinsicId, loweredArgs[0]?.type, type),
    args: loweredArgs,
  };
  if (refuseConstCall(call, display, node, sourceFile, scope, diagnostics)) return undefined;
  return call;
}

function broadcastComponentwiseScalar(fn: string, args: readonly Expr[]): Expr[] {
  if ((fn !== 'min' && fn !== 'max') || args.length !== 2) return [...args];
  const first = args[0]!;
  const second = args[1]!;
  if (first.type.kind !== 'vec' || second.type.kind !== 'scalar') return [...args];
  if (first.type.elem !== second.type.scalar) return [...args];
  return [
    first,
    {
      op: 'construct',
      type: first.type,
      args: [second],
    },
  ];
}

function lowerMatrixCtor(
  shape: { cols: 2 | 3 | 4; rows: 2 | 3 | 4 },
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const { cols, rows } = shape;
  const type: ShaderType = { kind: 'mat', cols, rows, elem: 'f32' };
  const shown = authorTypeText(type);
  const colT: ShaderType = { kind: 'vec', n: rows, elem: 'f32' };
  const args: Expr[] = [];
  for (const arg of node.arguments) {
    const lowered = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    if (refuseOptionalUse(lowered, arg, sourceFile, diagnostics)) return undefined;
    args.push(lowered);
  }

  if (args.length === 0) {
    const zero: Expr = { op: 'lit', type: f32T, value: 0 };
    return {
      op: 'construct',
      type,
      args: Array.from({ length: cols }, () => ({
        op: 'construct' as const,
        type: colT,
        args: Array.from({ length: rows }, () => zero),
      })),
    };
  }

  if (args.length === 1 && args[0]!.type.kind === 'mat') {
    const from = args[0]!;
    const src = from.type as Extract<ShaderType, { kind: 'mat' }>;
    if (src.elem !== 'f32') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${shown} cannot be built from ${authorTypeText(src)}: the emulated-double matrices are ` +
          `their own square shapes and do not convert.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (src.cols < cols || src.rows < rows) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${shown} cannot be built from the smaller ${authorTypeText(src)}: this surface truncates a ` +
          `matrix and does not grow one, since the components it would have to invent are a ` +
          `choice the author should make. Write the columns out.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return {
      op: 'construct',
      type,
      args: Array.from({ length: cols }, (_, c): Expr => {
        const column: Expr = {
          op: 'index',
          type: { kind: 'vec', n: src.rows, elem: 'f32' },
          base: from,
          idx: { op: 'lit', type: i32T, value: c },
        };
        return src.rows === rows
          ? column
          : { op: 'member', type: colT, base: column, field: 'xyzw'.slice(0, rows) };
      }),
    };
  }

  if (
    args.length === cols &&
    args.every((a) => a.type.kind === 'vec' && a.type.n === rows && a.type.elem === 'f32')
  ) {
    return { op: 'construct', type, args };
  }

  if (args.length === cols * rows) {
    const bad = args.findIndex((a) => typeKey(a.type) !== 'f32');
    if (bad >= 0) {
      pushDiag(
        diagnostics,
        sourceFile,
        node.arguments[bad] ?? node,
        `${shown} takes f32 components; argument ${bad + 1} is ${authorTypeText(args[bad]!.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return {
      op: 'construct',
      type,
      args: Array.from({ length: cols }, (_, c) => ({
        op: 'construct' as const,
        type: colT,
        args: args.slice(c * rows, c * rows + rows),
      })),
    };
  }

  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${shown} takes ${cols} vec${rows} columns, ${cols * rows} f32 components, a larger ` +
      `matrix to truncate, or nothing for the zero matrix; got ${args.length} argument(s)` +
      `${args.length > 0 ? ` (${args.map((a) => authorTypeText(a.type)).join(', ')})` : ''}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return undefined;
}

function ctorElemType(elem: VecCtorElem): ShaderType | undefined {
  if (elem === 'f32') return f32T;
  if (elem === 'i32') return i32T;
  if (elem === 'u32') return u32T;
  if (elem === 'bool') return boolT;
  return undefined;
}

function isBareNumericLiteral(node: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(node)) return isBareNumericLiteral(node.expression);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return isBareNumericLiteral(node.operand);
  }
  return ts.isNumericLiteral(node) || isAbstractRead(node) || isUndecidedRead(node);
}

const FIXED_LITERAL_KINDS: Readonly<Record<string, Readonly<Record<number, ShaderType>>>> = {
  ldexp: { 1: i32T },
  extractBits: { 1: u32T, 2: u32T },
  insertBits: { 2: u32T, 3: u32T },
};

function retargetIntrinsicLiterals(
  args: Expr[],
  node: ts.CallExpression,
  intrinsicId: string,
): void {
  if (intrinsicId === 'length' || intrinsicId === 'distance' || intrinsicId === 'dot') return;
  const fixed = FIXED_LITERAL_KINDS[intrinsicId] ?? {};
  for (const [index, kind] of Object.entries(fixed)) {
    const i = Number(index);
    const argNode = node.arguments[i];
    if (argNode && args[i]) args[i] = retargetIntLitCtx(args[i]!, argNode, kind);
  }
  const typedIndex = node.arguments.findIndex(
    (a, i) => !isBareNumericLiteral(a) && !(args[i] !== undefined && isKindlessBitwise(args[i]!)),
  );
  const peerIndex =
    typedIndex >= 0 ? typedIndex : node.arguments.findIndex((a) => !isBareNumericLiteral(a));
  const toPeer = (e: Expr, n: ts.Expression, t: ShaderType): Expr =>
    isKindlessBitwise(e) ? retargetIntLit(e, n, t) : retargetIntLitCtx(e, n, t);
  const peer = peerIndex >= 0 ? args[peerIndex]?.type : undefined;
  if (!peer && !mathTakesElem(intrinsicId, 'f32') && mathTakesElem(intrinsicId, 'i32')) {
    for (let i = 0; i < args.length; i++) {
      if (fixed[i] !== undefined) continue;
      const argNode = node.arguments[i];
      if (argNode && args[i] && isIntegerLiteralTree(argNode)) {
        args[i] = retargetIntLitCtx(args[i]!, argNode, i32T);
      }
    }
  }
  if (!peer) return;
  const target = literalPeerType(peer);
  if (peerIndex > 0 && target.kind === 'scalar' && mathTakesElem(intrinsicId, target.scalar)) {
    const argNode = node.arguments[0];
    if (argNode && args[0] && fixed[0] === undefined) {
      args[0] = toPeer(args[0], argNode, target);
    }
  }
  for (let i = 1; i < args.length; i++) {
    if (fixed[i] !== undefined) continue;
    const argNode = node.arguments[i];
    if (!argNode) continue;
    if (intrinsicId === 'mix' && i === 2 && isF64(target)) {
      args[i] = retargetIntLitCtx(args[i]!, argNode, f32T);
      continue;
    }
    args[i] = toPeer(args[i]!, argNode, target);
  }
}

function lowerStructuredClone(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.arguments.length !== 1) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `structuredClone expects 1 argument(s), got ${node.arguments.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const value = scope.lower.expression(node.arguments[0]!, sourceFile, scope, diagnostics);
  if (value === undefined) return undefined;
  const classes = new Set(
    scope
      .classOrigins()
      .filter((c) => c.spelling === 'class')
      .map((c) => c.decl.name),
  );
  const seen = new Set<string>();
  const classIn = (t: ShaderType): string | undefined => {
    if (t.kind === 'array') return classIn(t.elem);
    if (t.kind !== 'struct' || seen.has(t.name)) return undefined;
    seen.add(t.name);
    if (classes.has(t.name)) return t.name;
    for (const f of scope.structByName(t.name)?.fields ?? []) {
      const inner = classIn(f.type);
      if (inner !== undefined) return inner;
    }
    return undefined;
  };
  const cls = classIn(value.type);
  if (cls !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `structuredClone gives back a plain object with no methods for an instance of the class ` +
        `"${cls}", which is not supported yet (change 0142, stage 3). To copy an instance, build ` +
        `one: new ${cls}(...), or a method of the class that returns a new one.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (value.type.kind === 'array' && value.type.size === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `structuredClone of an array with no size needs storage for a copy of a length known only ` +
        `when the program runs, which is not supported yet (change 0142, stage 3).`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  return value;
}

function lowerSelectCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (node.arguments.length !== 3) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `select expects 3 argument(s), got ${node.arguments.length}. ` +
        "The order is WGSL's: select(falseValue, trueValue, cond).",
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const lowered: Expr[] = [];
  for (const arg of node.arguments) {
    const one = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (!one) return undefined;
    lowered.push(one);
  }
  let [ifFalse, ifTrue] = lowered as [Expr, Expr];
  const cond = lowered[2]!;
  const perComponent = cond.type.kind === 'vec' && cond.type.elem === 'bool';
  if (typeKey(cond.type) !== 'bool' && !perComponent) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.arguments[2]!,
      `select condition must be bool or a vector of bools, got ${authorTypeText(cond.type)}. ` +
        "The order is WGSL's: select(falseValue, trueValue, cond).",
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  ifFalse = retargetIntLit(ifFalse, node.arguments[0]!, ifTrue.type);
  ifTrue = retargetIntLit(ifTrue, node.arguments[1]!, ifFalse.type);
  if (typeKey(ifTrue.type) !== typeKey(ifFalse.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `select arm type mismatch: ${authorTypeText(ifFalse.type)} vs ${authorTypeText(ifTrue.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (perComponent && cond.type.kind === 'vec') {
    if (ifTrue.type.kind === 'vec64' && ifTrue.type.n === cond.type.n) {
      const n = cond.type.n;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `select with a ${authorTypeText(cond.type)} condition has no emulated-double form; got ` +
          `${authorTypeText(ifTrue.type)} arms. The fp64 pass picks a vector of doubles whole, by one ` +
          `bool — narrow the arms, select(vec${n}(a), vec${n}(b), m), or keep the doubles with ` +
          `min(a, b) or max(a, b) where the pick is a componentwise minimum or maximum.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (ifTrue.type.kind !== 'vec' || ifTrue.type.n !== cond.type.n) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `select with a ${authorTypeText(cond.type)} condition picks per component and needs ` +
          `${cond.type.n}-component arms; got ${authorTypeText(ifTrue.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
  }
  return markOrderedSelect({ op: 'select', type: ifTrue.type, cond, ifTrue, ifFalse });
}

function lowerBoolReduce(
  name: 'any' | 'all',
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const operand = node.arguments[0]!;
  const peek = peekingReads(() => scope.lower.expression(operand, sourceFile, scope, []));
  if (!peek) return scope.lower.expression(operand, sourceFile, scope, diagnostics);
  if (peek.type.kind === 'scalar' && peek.type.scalar === 'bool') {
    return scope.lower.expression(operand, sourceFile, scope, diagnostics);
  }
  if (peek.type.kind !== 'vec' || peek.type.elem !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${name}(v) takes a bool or a vector of bools, which a comparison of two vectors gives ` +
        `(§27); got ${authorTypeText(peek.type)}.` +
        (peek.type.kind === 'array'
          ? ` For an array, ${name}(xs, p) was removed: write ${REMOVED_FOLDS[name]}.`
          : ''),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const arg = scope.lower.expression(operand, sourceFile, scope, diagnostics);
  if (!arg) return undefined;
  return { op: 'call', type: boolT, fn: name, args: [arg] };
}

const QUANTIZE_ID: Readonly<Record<number, string>> = {
  1: 'quantizeToF16',
  2: 'quantizeToF16Vec2',
  3: 'quantizeToF16Vec3',
  4: 'quantizeToF16Vec4',
};

const BITCAST_ID: Readonly<
  Record<
    string,
    {
      readonly id: string;
      readonly to: ShaderType;
      readonly from: ShaderType;
      readonly article: string;
    }
  >
> = {
  u32: { id: 'bitcastU32', to: u32T, from: f32T, article: 'an' },
  f32: { id: 'bitcastF32', to: f32T, from: u32T, article: 'a' },
  vec2u: { id: 'bitcastVec2U32', to: vec2uT, from: vec2fT, article: 'a' },
  vec3u: { id: 'bitcastVec3U32', to: vec3uT, from: vec3fT, article: 'a' },
  vec4u: { id: 'bitcastVec4U32', to: vec4uT, from: vec4fT, article: 'a' },
  vec2: { id: 'bitcastVec2F32', to: vec2fT, from: vec2uT, article: 'a' },
  vec3: { id: 'bitcastVec3F32', to: vec3fT, from: vec3uT, article: 'a' },
  vec4: { id: 'bitcastVec4F32', to: vec4fT, from: vec4uT, article: 'a' },
};

function lowerBitBuiltinCall(
  id: string,
  args: readonly Expr[],
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const dotResult = PACKED_DOTS[id];
  if (dotResult) {
    if (!arityPlain(id, args, 2, node, sourceFile, diagnostics)) return undefined;
    for (const [i, a] of args.entries()) {
      const retyped = retargetIntLitCtx(a, node.arguments[i]!, u32T);
      if (typeKey(retyped.type) !== 'u32') {
        pushDiag(
          diagnostics,
          sourceFile,
          node.arguments[i]!,
          `${id} reads each argument as four packed bytes, so both are u32; ` +
            `argument ${String(i + 1)} is ${authorTypeText(a.type)}. Write u32(x).`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      (args as Expr[])[i] = retyped;
    }
    return { op: 'call', type: dotResult, fn: id, args: [...args] };
  }
  if (!arityPlain(id, args, 1, node, sourceFile, diagnostics)) return undefined;
  const arg = args[0]!;
  if (id === 'bitcast') {
    const written = node.typeArguments?.[0]?.getText(sourceFile);
    const target = written === undefined ? undefined : BITCAST_ID[written];
    if (!target) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `bitcast needs the type to read the bits as: u32 or f32, or a vector of them, ` +
          `bitcast<u32>(x), bitcast<f32>(x), bitcast<vec4u>(v), bitcast<vec4>(v)` +
          `${written === undefined ? '' : `; got bitcast<${written}>`}. Those are the element ` +
          `types the IR carries today; the signed forms are not here yet.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (typeKey(arg.type) !== typeKey(target.from)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `bitcast<${written}> reads the bits of ${target.article} ${authorTypeText(target.from)}; got ` +
          `${authorTypeText(arg.type)}. A bitcast reinterprets 32 bits, it does not convert: ` +
          `${written}(x) is the conversion.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return { op: 'call', type: target.to, fn: target.id, args: [arg] };
  }
  if (id === 'quantizeToF16') {
    const n =
      arg.type.kind === 'scalar' && arg.type.scalar === 'f32'
        ? 1
        : arg.type.kind === 'vec' && arg.type.elem === 'f32'
          ? arg.type.n
          : 0;
    if (n === 0) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `quantizeToF16 takes an f32 or a vector of them; got ${authorTypeText(arg.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    return { op: 'call', type: arg.type, fn: QUANTIZE_ID[n]!, args: [arg] };
  }
  const sig = BIT_BUILTINS[id]!;
  const fixed = typeKey(sig.arg) === 'u32' ? retargetIntLitCtx(arg, node.arguments[0]!, u32T) : arg;
  if (typeKey(fixed.type) !== typeKey(sig.arg)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} takes a ${authorTypeText(sig.arg)}; got ${authorTypeText(fixed.type)}. WGSL gives it one ` +
        (PACKED_4X8_IDS.has(id)
          ? `overload, and TypeShade emits no GLSL ES 3.00 form of it yet.`
          : `overload, and GLSL ES 3.00 the same.`),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  return { op: 'call', type: sig.result, fn: id, args: [fixed] };
}

function arityPlain(
  id: string,
  args: readonly Expr[],
  want: number,
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (args.length === want) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${id} expects ${want} argument(s), got ${args.length}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return false;
}

function lowerTextureCall(
  id: string,
  args: readonly Expr[],
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (id === 'textureGather' || id === 'textureGatherCompare') {
    return lowerGatherCall(id, args, node, sourceFile, scope, diagnostics);
  }
  const tex = args[0];
  if (tex && tex.type.kind === 'storage-texture') {
    return lowerStorageTextureCall(id, tex.type, args, node, sourceFile, diagnostics);
  }
  if (tex && tex.type.kind === 'depth-texture') {
    return lowerDepthTextureCall(id, tex.type, args, node, sourceFile, diagnostics);
  }
  if (!tex || tex.type.kind !== 'texture') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} takes a texture as its first argument.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (id === 'textureStore') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `textureStore writes a storage texture; "${authorTypeText(tex.type)}" is a sampled texture, ` +
        `which is read through a sampler and never written. Declare the binding as ` +
        `texture_storage_2d<"rgba8unorm", "write"> (or whichever format) to write to it.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (tex.type.dim === '2d-ms') {
    return lowerMultisampledCall(id, tex.type, args, node, sourceFile, diagnostics);
  }
  const suffix = arraySuffix(tex.type.dim);
  const isArray = suffix !== '';
  const shown = authorTypeText(tex.type);
  const texel: ShaderType = { kind: 'vec', n: 4, elem: tex.type.elem };
  if (id === 'textureSampleCompare' || id === 'textureSampleCompareLevel') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} compares against a depth texture; "${authorTypeText(tex.type)}" is a sampled colour ` +
        `texture with no depth to compare. Declare the shadow map "texture_depth_2d" and read ` +
        `it with a "sampler_comparison".`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (
    (id === 'textureSample' || id === 'textureSampleLevel') &&
    args[1]?.type.kind === 'sampler-comparison'
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} filters a texel through an ordinary sampler; a sampler_comparison compares a ` +
        `reference depth against the texel instead, and reads a texture_depth_2d with ` +
        `textureSampleCompare. Declare this sampler "sampler" to sample with it.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  switch (id) {
    case 'textureDimensions': {
      const out = dimsArgs(id, args, node, sourceFile, diagnostics);
      if (!out) return undefined;
      if (tex.type.dim === '1d')
        return { op: 'call', type: u32T, fn: 'textureDimensions1d', args: out };
      return tex.type.dim === '3d'
        ? { op: 'call', type: vec3uT, fn: 'textureDimensions3d', args: out }
        : { op: 'call', type: vec2uT, fn: id, args: out };
    }
    case 'textureNumSamples':
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `textureNumSamples takes a texture_multisampled_2d; a ${shown} has one sample per texel.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    case 'textureNumLayers':
      if (!isArray) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          tex.type.dim === '1d'
            ? `textureNumLayers needs a texture_2d_array; a texture_1d has no layers.`
            : tex.type.dim === 'cube'
              ? `textureNumLayers needs a texture_2d_array or a texture_cube_array; a texture_cube has six faces, not layers.`
              : tex.type.dim === '3d'
                ? `textureNumLayers needs a texture_2d_array; a texture_3d has depth, not layers: ` +
                  `textureDimensions(t).z is its slice count.`
                : `textureNumLayers needs a texture_2d_array; a plain 2D texture has no layers.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      return arity(id, args, 1, node, sourceFile, diagnostics)
        ? { op: 'call', type: u32T, fn: id, args: [...args] }
        : undefined;
    case 'textureSample':
    case 'textureSampleLevel':
    case 'textureSampleBias':
    case 'textureSampleGrad': {
      if (tex.type.elem !== 'f32') {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${id} needs a float texture; ${shown} is read with ` +
            `${tex.type.dim === 'cube' || tex.type.dim === 'cube-array' ? 'textureGather' : 'textureLoad'}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      if (tex.type.dim === '1d' && (id === 'textureSampleBias' || id === 'textureSampleGrad')) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${id} has no texture_1d form on WGSL; a ${shown} is read with textureSample, ` +
            `textureSampleLevel or textureLoad.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      const base = id === 'textureSample' ? 3 : id === 'textureSampleGrad' ? 5 : 4;
      const want = isArray ? base + 1 : base;
      if (!arity(id, args, want, node, sourceFile, diagnostics)) return undefined;
      if (
        !vecArg(id, tex.type, args[2]!, node.arguments[2]!, 'coordinate', sourceFile, diagnostics)
      )
        return undefined;
      const fn = `${id}${suffix}`;
      const out = [...args];
      if (isArray) {
        const layer = intArg(
          id,
          out[3]!,
          node.arguments[3]!,
          i32T,
          'layer',
          sourceFile,
          diagnostics,
        );
        if (!layer) return undefined;
        out[3] = layer;
      }
      if (id === 'textureSampleLevel' || id === 'textureSampleBias') {
        const k = isArray ? 4 : 3;
        const lod = floatArg(
          id,
          out[k]!,
          node.arguments[k]!,
          id === 'textureSampleBias' ? 'bias' : 'level',
          sourceFile,
          diagnostics,
        );
        if (!lod) return undefined;
        out[k] = lod;
      }
      if (id === 'textureSampleGrad') {
        const first = isArray ? 4 : 3;
        for (const k of [first, first + 1]) {
          if (
            !vecArg(id, tex.type, out[k]!, node.arguments[k]!, 'gradient', sourceFile, diagnostics)
          )
            return undefined;
        }
      }
      return { op: 'call', type: texel, fn, args: out };
    }
    case 'textureLoad': {
      if (tex.type.dim === 'cube' || tex.type.dim === 'cube-array') {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `textureLoad has no cube form on either target: a ${shown} is looked up by ` +
            `direction, so read it with textureSample or textureSampleLevel.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      const want = isArray ? 4 : 3;
      if (!arity(id, args, want, node, sourceFile, diagnostics)) return undefined;
      if (
        !vecArg(id, tex.type, args[1]!, node.arguments[1]!, 'coordinate', sourceFile, diagnostics)
      )
        return undefined;
      if (tex.type.dim === '1d') {
        const c = intArg(
          id,
          args[1]!,
          node.arguments[1]!,
          i32T,
          'coordinate',
          sourceFile,
          diagnostics,
        );
        if (!c) return undefined;
        args = [args[0]!, c, ...args.slice(2)];
      }
      const out = [...args];
      if (isArray) {
        const layer = intArg(
          id,
          out[2]!,
          node.arguments[2]!,
          i32T,
          'layer',
          sourceFile,
          diagnostics,
        );
        if (!layer) return undefined;
        out[2] = layer;
      }
      const levelIndex = isArray ? 3 : 2;
      const level = intArg(
        id,
        out[levelIndex]!,
        node.arguments[levelIndex]!,
        u32T,
        'mip level',
        sourceFile,
        diagnostics,
      );
      if (!level) return undefined;
      out[levelIndex] = level;
      const unsignedCoord = out[1]!.type.kind === 'vec' && out[1]!.type.elem === 'u32';
      const fn = isArray
        ? unsignedCoord
          ? 'textureLoadArrayU'
          : 'textureLoadArray'
        : unsignedCoord
          ? tex.type.dim === '3d'
            ? 'textureLoad3dU'
            : 'textureLoadU'
          : id;
      return { op: 'call', type: texel, fn, args: out };
    }
    default:
      return undefined;
  }
}

function vectorCtorType(n: 2 | 3 | 4, elem: VecCtorElem): ShaderType {
  if (elem === 'f64') return { kind: 'vec64', n };
  return { kind: 'vec', n, elem };
}

function isConvertibleVector(t: ShaderType, ctor: { n: 2 | 3 | 4; elem: VecCtorElem }): boolean {
  if (ctor.elem === 'f64') return false;
  return t.kind === 'vec' && t.n === ctor.n && t.elem !== ctor.elem;
}

function isVectorCtorScalar(t: ShaderType, elem: VecCtorElem): boolean {
  if (elem === 'f64') return t.kind === 'f64';
  return t.kind === 'scalar' && t.scalar === elem;
}

function isVectorCtorArg(t: ShaderType, elem: VecCtorElem): boolean {
  if (elem === 'f64') return t.kind === 'f64' || t.kind === 'vec64';
  return isVectorCtorScalar(t, elem) || (t.kind === 'vec' && t.elem === elem);
}

function flattenF64VectorArgs(args: readonly Expr[]): Expr[] {
  const flattened: Expr[] = [];
  for (const arg of args) {
    if (arg.type.kind !== 'vec64') {
      flattened.push(arg);
      continue;
    }
    for (const field of 'xyzw'.slice(0, arg.type.n)) {
      flattened.push({ op: 'member', type: { kind: 'f64' }, base: arg, field });
    }
  }
  return flattened;
}

function vectorComponentCount(args: readonly Expr[]): number {
  return args.reduce((count, arg) => {
    if (arg.type.kind === 'vec' || arg.type.kind === 'vec64') return count + arg.type.n;
    return count + 1;
  }, 0);
}

function isFunctionArgument(arg: ts.Expression, scope: LoweringScope): boolean {
  if (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) return true;
  return (
    ts.isIdentifier(arg) &&
    scope.resolve(arg.text) === undefined &&
    (scope.resolveCallee(arg.text) !== undefined || scope.isGenericFunction(arg.text))
  );
}
