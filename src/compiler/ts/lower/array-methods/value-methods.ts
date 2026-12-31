import { atomicCopyDiagnostic } from '../../atomic-copy.js';
import { holdsAtomic } from '../../module-vars/atomic-holders.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { CallExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { madeNamer, shownName } from '../../../../core/ir/marked-names.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { boolT, f32T, i32T, isF64, u32T, voidT } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, writableRemedy, type LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { lowerScalarCast } from '../../numeric.js';
import { retargetDeclaredIntLit } from '../../lit-coerce.js';
import { widenToDouble } from '../../widen-to-double.js';
import { spanOf } from '../../span.js';
import { SELF } from '../../receiver-name.js';
import { searchElementRefusal, sharedFillRefusal } from './value-refusals.js';
import { isReplacedBeforeTheLoop } from './replaced-receiver.js';
import { push } from './push.js';
import { isNewObject } from '../../new-object.js';
import { refuseSearchReadings } from './search-readings.js';
import { pathRoot, rebase, pathKey } from './capture-path.js';
import { I32_MAX, KERNEL_LOOPS } from './loop-limits.js';
import { lowerIntoPlace } from '../counter-reading.js';
import { fixedLengthOf } from '../fixed-length.js';

type ValueMethod = 'fill' | 'indexOf' | 'lastIndexOf' | 'includes';

const SEARCHED: ReadonlySet<string> = new Set(['f32', 'f64', 'i32', 'u32', 'bool']);

const asSingle = (x: Expr): Expr =>
  isF64(x.type) ? { op: 'call', type: f32T, fn: 'f32', args: [x] } : x;

export function lowerValueMethod(
  node: CallExpression,
  callee: PropertyAccessExpression,
  recv: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const method = callee.name.text as ValueMethod;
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
  const fixed = arrayType.size !== undefined;
  const args = node.arguments;
  if (args.length !== 1) {
    return push(
      diagnostics,
      sourceFile,
      args.length === 0 ? node : args[1]!,
      args.length === 0
        ? `"${shown}" takes the value to ${method === 'fill' ? 'store' : 'look for'}.`
        : `"${shown}" takes one argument here, the value. The index to start or stop at is not ` +
            `taken in this version: write the loop, "for (let i = start; i < end; i++) { … }".`,
      TS_CODES.ARITY_MISMATCH,
    );
  }
  const search = method !== 'fill';
  const scalar = isF64(elem) ? 'f64' : elem.kind === 'scalar' ? elem.scalar : undefined;
  if (search && (scalar === undefined || !SEARCHED.has(scalar))) {
    return searchElementRefusal(elem, shown, recvText, callee.name, sourceFile, diagnostics);
  }
  if (scope.owner() === undefined) {
    return push(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" runs over each element, which a function's body does: call it inside the ` +
        `function that needs it.`,
      TS_CODES.UNSUPPORTED,
    );
  }
  const arg = args[0]!;
  const lowered = lowerIntoPlace(arg, elem, sourceFile, scope, diagnostics);
  if (lowered === undefined) return undefined;
  const typed = retargetDeclaredIntLit(lowered, arg, elem);
  const value = search && isF64(elem) ? widenToDouble(typed) : typed;
  if (typeKey(value.type) !== typeKey(elem)) {
    return push(
      diagnostics,
      sourceFile,
      arg,
      `"${shown}" takes a ${authorTypeText(elem)}, the element of "${recvText}"; got a ` +
        `${authorTypeText(value.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
  }
  const site = { call: node, receiver: callee.expression, arg, value, shown, recvText };
  if (search && (scalar === 'i32' || scalar === 'u32')) {
    if (refuseSearchReadings(site, sourceFile, scope, diagnostics)) return undefined;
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
  const kernelArray = !fixed && recv.op === 'param';
  if (method === 'fill' && holdsAtomic(elem, (name) => scope.structByName(name))) {
    diagnostics.push(atomicCopyDiagnostic(elem, sourceFile, undefined, node));
    return undefined;
  }
  if (method === 'fill' && kernelArray && (elem.kind === 'struct' || elem.kind === 'array'))
    return sharedFillRefusal(elem, shown, recvText, callee.name, sourceFile, diagnostics);
  const isGlobal =
    rootBinding?.kind === 'binding' ||
    rootBinding?.kind === 'modvar' ||
    rootBinding?.kind === 'module';
  const global = root !== undefined && (root.op === 'constref' || isGlobal || kernelArray);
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
  let through: string | undefined;
  if (method === 'fill' && !kernelArray) {
    const local = recv.op === 'varref' ? scope.resolveIr(recv.name) : undefined;
    if (global) {
      if (root?.op === 'constref' || rootBinding === undefined || !rootBinding.mutable)
        return push(
          diagnostics,
          sourceFile,
          callee.expression,
          `"${shown}" writes "${recvText}", which this shader may only read.` +
            (rootBinding === undefined ? '' : writableRemedy(rootBinding, sourceFile)),
          TS_CODES.UNSUPPORTED,
        );
    } else if (
      local?.kind === 'local' &&
      (local.mutable || local.toVar !== undefined) &&
      !(scope.isInOwnTemp(recv) && !isNewObject(callee.expression, sourceFile, recv.type))
    ) {
      local.toVar?.();
      through = recv.op === 'varref' ? recv.name : undefined;
    } else {
      return push(
        diagnostics,
        sourceFile,
        callee.expression,
        `"${shown}" writes the array it is called on, which here is a value no name holds: ` +
          `call it on an array variable by its name, or on a storage binding.`,
        TS_CODES.UNSUPPORTED,
      );
    }
  }

  const fresh = madeNamer([SELF]);
  const hoisted: { name: string; type: ShaderType; arg: Expr }[] = [];
  let arrayParam: { name: string; inout: boolean; arg: Expr } | undefined;
  let arrayIn: Expr;
  let reading: string;
  const isInMemory = rootBinding?.kind === 'binding' && method !== 'fill';
  const mayBeReplaced =
    fixed &&
    ((rootBinding?.kind === 'modvar' && scope.runsCode(value)) ||
      ((rootBinding?.kind === 'modvar' || isInMemory) &&
        isReplacedBeforeTheLoop(node, callee.expression, sourceFile)));
  if (global && !mayBeReplaced) {
    arrayIn = rebase(recv, globalRoot!, fresh, hoisted);
    reading = `${kernelArray ? 'kernel' : 'global'}:${pathKey(arrayIn)}`;
  } else {
    const name = fresh(recv.op === 'varref' ? shownName(recv.name) : 'xs');
    const isWritten = through !== undefined || (global && method === 'fill');
    arrayParam = { name, inout: isWritten, arg: recv };
    arrayIn = { op: 'param', type: arrayType, name };
    reading = isWritten ? 'through' : 'value';
  }
  const valueName = fresh('v');
  const counter = fresh('i');
  const accName = fresh('r');

  const built = scope.buildFunction(
    ['array', method, typeKey(arrayType), reading].join('|'),
    `array_${method}`,
    shown,
    [],
    (name) => {
      const lit = (type: ShaderType, v: number | boolean): Expr => ({ op: 'lit', type, value: v });
      const kernel = kernelArray;
      const counterT = kernel ? u32T : i32T;
      const i: Expr = { op: 'varref', type: counterT, name: counter };
      const index: Expr = kernel ? (lowerScalarCast('i32', i) as Expr) : i;
      const length: Expr = { op: 'call', type: u32T, fn: 'arrayLength', args: [arrayIn] };
      const bound: Expr =
        fixedLengthOf(arrayType, 'i32', scope) ??
        (kernel ? length : (lowerScalarCast('i32', length) as Expr));
      const at = (idx: Expr): Expr => ({ op: 'index', type: elem, base: arrayIn, idx });
      const v: Expr = { op: 'param', type: elem, name: valueName };
      const loop = (body: Stmt[]): Stmt => ({
        s: 'for',
        init: { s: 'var', name: counter, type: counterT, init: lit(counterT, 0) },
        cond: { op: 'compare', type: boolT, cop: '<', a: i, b: bound },
        update: {
          s: 'assign',
          target: i,
          expr: { op: 'binop', type: counterT, bop: '+', a: i, b: lit(counterT, 1) },
        },
        body,
        ...(kernel ? { counted: { name: counter, op: 'add' as const, step: 1, start: 0 } } : {}),
      });
      // Why: a NaN is told by its bits, which every tier keeps (change 0045), and not by
      // `x != x`.
      const isNaN = (x: Expr): Expr => ({
        op: 'compare',
        type: boolT,
        cop: '>',
        a: {
          op: 'binop',
          type: u32T,
          bop: '&',
          a: { op: 'call', type: u32T, fn: 'bitcastU32', args: [asSingle(x)] },
          b: lit(u32T, 0x7fffffff),
        },
        b: lit(u32T, 0x7f800000),
      });
      const same = (x: Expr): Expr => {
        const eq: Expr = { op: 'compare', type: boolT, cop: '==', a: x, b: v };
        return method === 'includes' && (scalar === 'f32' || scalar === 'f64')
          ? {
              op: 'logical',
              type: boolT,
              lop: '||',
              a: eq,
              b: { op: 'logical', type: boolT, lop: '&&', a: isNaN(x), b: isNaN(v) },
            }
          : eq;
      };
      const last = method === 'lastIndexOf';
      let ret: ShaderType;
      let body: Stmt[];
      if (method === 'fill') {
        ret = voidT;
        body = [loop([{ s: 'assign', target: at(i), expr: v }])];
      } else if (kernel) {
        const includes = method === 'includes';
        const rt = includes ? u32T : i32T;
        const r: Expr = { op: 'varref', type: rt, name: accName };
        const empty = includes ? 0 : last ? -1 : I32_MAX;
        const update: Stmt = includes
          ? { s: 'assignOp', target: r, bop: '|', expr: lit(u32T, 1) }
          : {
              s: 'assign',
              target: r,
              expr: { op: 'call', type: i32T, fn: last ? 'max' : 'min', args: [r, index] },
            };
        ret = includes ? boolT : i32T;
        body = [
          { s: 'var', name: accName, type: rt, init: lit(rt, empty) },
          loop([{ s: 'if', arms: [{ cond: same(at(i)), body: [update] }] }]),
          {
            s: 'return',
            expr: includes
              ? { op: 'compare', type: boolT, cop: '!=', a: r, b: lit(u32T, 0) }
              : last
                ? r
                : {
                    op: 'select',
                    type: i32T,
                    cond: { op: 'compare', type: boolT, cop: '==', a: r, b: lit(i32T, I32_MAX) },
                    ifTrue: lit(i32T, -1),
                    ifFalse: r,
                  },
          },
        ];
      } else {
        const k: Expr = last
          ? {
              op: 'binop',
              type: i32T,
              bop: '-',
              a: { op: 'binop', type: i32T, bop: '-', a: bound, b: lit(i32T, 1) },
              b: i,
            }
          : i;
        const found: Expr = method === 'includes' ? lit(boolT, true) : k;
        ret = method === 'includes' ? boolT : i32T;
        body = [
          loop([{ s: 'if', arms: [{ cond: same(at(k)), body: [{ s: 'return', expr: found }] }] }]),
          {
            s: 'return',
            expr: method === 'includes' ? lit(boolT, false) : lit(i32T, -1),
          },
        ];
      }
      return {
        name,
        params: [
          ...(arrayParam === undefined
            ? []
            : [
                {
                  name: arrayParam.name,
                  type: arrayType as ShaderType,
                  ...(arrayParam.inout ? { mode: 'inout' as const } : {}),
                },
              ]),
          ...hoisted.map((h) => ({ name: h.name, type: h.type })),
          { name: valueName, type: elem },
        ],
        ret,
        body,
      };
    },
  );
  if (built === undefined) return undefined;
  if (kernelArray) KERNEL_LOOPS.set(built, method);
  return {
    op: 'call',
    type: built.ret,
    fn: built.name,
    args: [
      ...(arrayParam === undefined ? [] : [arrayParam.arg]),
      ...hoisted.map((h) => h.arg),
      value,
    ],
    declRef: built,
    span: spanOf(sourceFile, node),
  };
}
