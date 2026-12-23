import { logicalTypeKey as typeKey } from '../optional.js';
import type { CallExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isArrowFunction, isFunctionExpression, isIdentifier } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT, i32T, voidT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { TS_CODES } from '../codes.js';
import { refusedAsValue } from './class-methods/refused-as-value.js';
import { retargetDeclaredIntLit } from '../lit-coerce.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { spanOf } from '../span.js';
import { captureArguments } from './local-functions/captures.js';
import { type FunctionShape } from './function-types.js';
import { liftWritten } from './function-args.js';
import { namedFunction } from './array-methods/named-function.js';
import { heldCallback } from '../function-values/held-callback.js';
import { movePendingShares } from './pending-shares.js';
import { push } from './array-methods/push.js';
import { bare, rootKey, pathRoot, rebase, pathKey } from './array-methods/capture-path.js';
import { KERNEL_LOOPS } from './array-methods/loop-limits.js';
import { lowerValueMethod } from './array-methods/value-methods.js';
import { loopFunction, type Method } from './array-methods/loop-function.js';
import { errorsOf } from './function/errors-of.js';
import { noteMisfit, runningDouble } from '../use-inference/running-double.js';
import { lowerIntoPlace } from './counter-reading.js';

const METHODS: ReadonlyMap<string, string> = new Map([
  ['map', 'f'],
  ['forEach', 'f'],
  ['some', 'p'],
  ['every', 'p'],
  ['reduce', 'f'],
  ['findIndex', 'p'],
  ['findLastIndex', 'p'],
]);
const VALUE_METHODS: ReadonlySet<string> = new Set(['fill', 'indexOf', 'lastIndexOf', 'includes']);

export const isArrayMethod = (name: string): boolean =>
  METHODS.has(name) || VALUE_METHODS.has(name);

// Implements: Rule 8.22
export const otherArrayMethod = (name: string): string =>
  `".${name}" is not one of an array's methods here, which are map, forEach, some, every, ` +
  `reduce, fill, findIndex, findLastIndex, indexOf, lastIndexOf, includes and slice() with no ` +
  `argument, which copies it. An array's length is fixed, so a change of length is a loop: ` +
  `"for (const x of xs) { … }".`;

export function lowerArrayMethod(
  node: CallExpression,
  callee: PropertyAccessExpression,
  recv: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (VALUE_METHODS.has(callee.name.text))
    return lowerValueMethod(node, callee, recv, sourceFile, scope, diagnostics);
  const method = callee.name.text as Method;
  const hint = METHODS.get(method)!;
  const written = callee.expression.getText(sourceFile);
  const recvText = written.length > 40 ? 'the array' : written;
  const shown = `${written.length > 40 ? 'xs' : written}.${method}`;
  if (recv.type.kind !== 'array') {
    return push(
      diagnostics,
      sourceFile,
      callee.name,
      `"${recvText}" is a ${authorTypeText(recv.type)}, and ".${method}" is a method of an array.`,
      TS_CODES.TYPE_MISMATCH,
    );
  }
  const arrayType = recv.type;
  const elem = arrayType.elem;
  const size = arrayType.size;
  const args = node.arguments;
  if (args.length === 0) {
    return push(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" takes a function: hand one over by its name, or write it here as an arrow ` +
        `function.`,
      TS_CODES.ARITY_MISMATCH,
    );
  }
  if (method !== 'reduce' && args.length > 1) {
    return push(
      diagnostics,
      sourceFile,
      args[1]!,
      `"${shown}" takes one argument here, the function. A second one, "thisArg", says what ` +
        `"this" is inside a function written with "function", and an arrow function reads the ` +
        `"this" around it already.`,
      TS_CODES.ARITY_MISMATCH,
    );
  }
  if (method === 'reduce' && args.length > 2) {
    return push(
      diagnostics,
      sourceFile,
      args[2]!,
      `"${shown}" takes a function and the value to start from, and this call passes ` +
        `${String(args.length)} arguments.`,
      TS_CODES.ARITY_MISMATCH,
    );
  }
  if (method === 'map' && size === undefined) {
    return push(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" would build an array as long as "${recvText}", which has no size before the ` +
        `host binds it, and an array with none exists only in storage. Run "${recvText}.forEach(…)" ` +
        `instead and store each value into a storage binding.`,
      TS_CODES.UNSUPPORTED,
    );
  }
  const init = method === 'reduce' ? args[1] : undefined;
  if (method === 'reduce' && init === undefined && size === undefined) {
    return push(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" with no value to start from starts from the first element, and "${recvText}" ` +
        `may have none: TypeScript throws a TypeError there, and a shader cannot throw. Hand it ` +
        `the value to start from, "${recvText}.reduce(f, 0.)".`,
      TS_CODES.ARITY_MISMATCH,
    );
  }
  if (scope.owner() === undefined) {
    return push(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" runs a function for each element, which a function's body does: call it ` +
        `inside the function that needs its value.`,
      TS_CODES.UNSUPPORTED,
    );
  }

  const fixed = size !== undefined;
  const full: ShaderType[] = [elem, i32T, ...(fixed ? [arrayType] : [])];
  const names = ['value', 'index', 'array'];
  let acc: ShaderType | undefined;
  let initExpr: Expr | undefined;
  const fnNode = bare(args[0]!);
  const writtenArrow = isArrowFunction(fnNode) || isFunctionExpression(fnNode) ? fnNode : undefined;
  const most = method === 'reduce' ? 4 : 3;
  const label = `"${hint}" of "${shown}"`;
  const plan = writtenArrow ? undefined : heldCallback(fnNode, most, label, sourceFile, scope);
  if (plan !== undefined && 'refused' in plan) {
    diagnostics.push(...plan.refused);
    return undefined;
  }
  const argument = writtenArrow ?? plan?.made;
  const bound = plan?.bound ?? [];
  if (method === 'reduce') {
    const firstParam = writtenArrow?.parameters[0];
    if (firstParam?.type !== undefined) {
      acc = mapTsTypeToShaderType(firstParam.type, sourceFile, diagnostics);
      if (acc === undefined) return undefined;
    } else if (argument === undefined && isIdentifier(fnNode)) {
      const named = scope.resolveCallee(fnNode.text);
      const captured = named === undefined ? 0 : scope.capturesOf(named.name).length;
      acc = named?.params[captured]?.type;
    }
    if (init !== undefined) {
      const lowered = lowerIntoPlace(init, acc, sourceFile, scope, diagnostics);
      if (lowered === undefined) return undefined;
      const stated = acc ?? runningDouble(sourceFile, init, elem);
      initExpr = stated === undefined ? lowered : retargetDeclaredIntLit(lowered, init, stated);
      if (acc === undefined) acc = initExpr.type;
      if (typeKey(initExpr.type) !== typeKey(acc)) {
        return push(
          diagnostics,
          sourceFile,
          init,
          `"${shown}" starts from "${init.getText(sourceFile)}", a ${authorTypeText(initExpr.type)}, ` +
            `and its function takes a ${authorTypeText(acc)} for the running value.`,
          TS_CODES.TYPE_MISMATCH,
        );
      }
    }
    acc ??= elem;
    full.unshift(acc);
    names.unshift('acc');
  }
  const ret: ShaderType | undefined =
    method === 'findIndex' || method === 'findLastIndex' || method === 'some' || method === 'every'
      ? boolT
      : method === 'forEach'
        ? voidT
        : method === 'reduce'
          ? acc
          : undefined;
  const text = (n: number): string =>
    `(${full
      .slice(0, n)
      .map((t, i) => `${names[i]!}: ${authorTypeText(t)}`)
      .join(', ')}) => ${ret === undefined ? '…' : authorTypeText(ret)}`;
  const shapeOf = (n: number): FunctionShape => ({
    params: full.slice(0, n),
    ret,
    text: text(n),
  });

  let f: FuncDecl | undefined;
  if (argument !== undefined) {
    const n = plan?.parameterCount ?? writtenArrow?.parameters.length ?? 0;
    if (!fixed && n > full.length) {
      return push(
        diagnostics,
        sourceFile,
        writtenArrow?.parameters[full.length] ?? fnNode,
        `"${recvText}" has no size before the host binds it, and a function cannot take an ` +
          `array with none: read "${recvText}" by its name inside the function instead.`,
        TS_CODES.UNSUPPORTED,
      );
    }
    const shape = shapeOf(Math.min(n, full.length));
    diagnostics.push(...(plan?.diagnostics ?? []));
    movePendingShares(plan?.diagnostics ?? [], diagnostics);
    const params = [...shape.params, ...bound.map((b) => b.type)];
    const before = errorsOf(diagnostics);
    f = liftWritten(argument, { ...shape, params }, hint, scope, sourceFile, diagnostics);
    if (init !== undefined && errorsOf(diagnostics) > before)
      noteMisfit(sourceFile, init, initExpr!, elem);
    if (f === undefined || !scope.calleeReady(f, writtenArrow ?? fnNode, sourceFile, diagnostics)) {
      return undefined;
    }
  } else if (isIdentifier(fnNode)) {
    f = namedFunction(
      fnNode,
      full.length,
      shapeOf,
      shown,
      hint,
      fixed,
      recvText,
      sourceFile,
      scope,
      diagnostics,
    );
    if (f === undefined) return undefined;
  } else {
    return push(
      diagnostics,
      sourceFile,
      args[0]!,
      `"${hint}" of "${shown}" takes a function, and "${args[0]!.getText(sourceFile)}" is no form ` +
        `it reads one from: hand over a name, an arrow function written there, a function value ` +
        `that a variable, a field, an element or a call holds, or a choice among those.`,
      TS_CODES.UNSUPPORTED,
    );
  }
  const keys = scope.capturesOf(f.name);
  const own = f.params.length - keys.length - bound.length;
  if (method === 'map' && f.ret.kind === 'void') {
    if (refusedAsValue(args[0]!, sourceFile, diagnostics)) return undefined;
    return push(
      diagnostics,
      sourceFile,
      args[0]!,
      `The function "${shown}" is handed returns nothing, so there is no element to build: ` +
        `return one from it, or call "${recvText}.forEach(…)" to run it for each element.`,
      TS_CODES.TYPE_MISMATCH,
    );
  }

  const root = pathRoot(recv);
  let rootBinding =
    root !== undefined && root.op === 'varref' ? scope.resolveIr(root.name) : undefined;
  let globalRoot = root;
  for (let hops = 0; rootBinding?.kind === 'local' && !rootBinding.mutable && hops < 8; hops++) {
    const to = rootBinding.aliasOf;
    if (to === undefined) break;
    rootBinding = scope.resolveIr(to);
    globalRoot = { op: 'varref', type: root!.type, name: to };
  }
  const isGlobal = (b: typeof rootBinding): boolean =>
    b?.kind === 'binding' || b?.kind === 'modvar' || b?.kind === 'module';
  const kernelArray = !fixed && recv.op === 'param';
  const global =
    root !== undefined && (root.op === 'constref' || isGlobal(rootBinding) || kernelArray);
  const key = root !== undefined && !global ? rootKey(callee.expression, scope) : undefined;
  const sharedAt = key === undefined ? -1 : keys.indexOf(key);
  if (!fixed && !global) {
    return push(
      diagnostics,
      sourceFile,
      callee.expression,
      `"${recvText}" has no size before the host binds it, so the loop reads it where it is ` +
        `bound: call "${method}" on the binding by its own name.`,
      TS_CODES.UNSUPPORTED,
    );
  }

  if (kernelArray && method !== 'forEach' && method !== 'reduce' && method !== 'map') {
    const through = f.params.slice(0, keys.length).find((p) => p.mode === 'inout');
    if (through !== undefined)
      return push(
        diagnostics,
        sourceFile,
        args[0]!,
        `The function "${shown}" is handed writes "${through.name}", and on a kernel function's ` +
          `array it runs for every element, where ECMAScript stops at the first that decides. ` +
          `Write "${through.name}" in a forEach or a for loop instead.`,
        TS_CODES.UNSUPPORTED,
      );
  }
  const capParams = f.params.slice(0, keys.length).map((p) => ({ ...p }));
  const taken = new Set(capParams.map((p) => p.name));
  const fresh = (base: string): string => {
    let name = base;
    for (let n = 1; taken.has(name); n++) name = `${base}_${String(n)}`;
    taken.add(name);
    return name;
  };
  const hoisted: { name: string; type: ShaderType; arg: Expr }[] = [];
  let byValue: { name: string; arg: Expr } | undefined;
  let arrayIn: Expr;
  let reading: string;
  if (global) {
    arrayIn = rebase(recv, globalRoot!, fresh, hoisted);
    reading = `${kernelArray ? 'kernel' : 'global'}:${pathKey(arrayIn)}`;
  } else if (sharedAt >= 0) {
    const through = capParams[sharedAt]!;
    arrayIn = rebase(recv, { op: 'param', type: through.type, name: through.name }, fresh, hoisted);
    reading = `shared:${String(sharedAt)}:${pathKey(arrayIn)}`;
  } else {
    const x = bare(callee.expression);
    const name = fresh(isIdentifier(x) ? x.text : 'xs');
    byValue = { name, arg: recv };
    arrayIn = { op: 'param', type: arrayType, name };
    reading = 'value';
  }
  const through = bound.map((arg) => {
    const name = fresh('callback');
    hoisted.push({ name, type: arg.type, arg });
    return { name, type: arg.type };
  });
  const initName = initExpr === undefined ? undefined : fresh('init');
  const counter = fresh('i');
  const outName = method === 'map' ? fresh('out') : undefined;
  const accName =
    method === 'reduce' ||
    (kernelArray &&
      (method === 'some' ||
        method === 'every' ||
        method === 'findIndex' ||
        method === 'findLastIndex'))
      ? fresh('acc')
      : undefined;

  const built = scope.buildFunction(
    [
      'array',
      method,
      typeKey(arrayType),
      f.name,
      reading,
      acc === undefined ? '-' : typeKey(acc),
      initExpr === undefined ? 'first' : 'init',
    ].join('|'),
    `array_${method}_${f.name}`,
    shown,
    keys,
    (name) =>
      loopFunction(name, method, f!, own, capParams, arrayIn, arrayType, {
        byValue: byValue?.name,
        hoisted,
        initName,
        acc,
        counter,
        outName,
        accName,
        kernel: kernelArray,
        through,
      }),
  );
  if (built === undefined) return undefined;
  if (kernelArray) KERNEL_LOOPS.add(built);
  const leading = captureArguments(built, shown, node, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  return {
    op: 'call',
    type: built.ret,
    fn: built.name,
    args: [
      ...leading,
      ...(byValue === undefined ? [] : [byValue.arg]),
      ...hoisted.map((h) => h.arg),
      ...(initExpr === undefined ? [] : [initExpr]),
    ],
    declRef: built,
    span: spanOf(sourceFile, node),
  };
}
