// Implements: Rule 6.2, an atomic builtin on a read binding (docs/language-design.md; traced in reqs/).

import { logicalTypeKey as typeKey } from '../optional.js';
import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { i32T, u32T, vec2uT } from '../../../core/ir/types.js';
import { ATOMIC_INTRINSICS } from '../../../core/intrinsics.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText, readOnlyPhrase, writableRemedy, type LoweringScope } from '../context.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { retargetIntLitCtx } from '../lit-coerce.js';
import { rootedIn } from './expression-prop/rooted.js';
import { builtinResultType } from '../../../core/builtins/resolve.js';

function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

export function atomicWithin(t: ShaderType): Extract<ShaderType, { kind: 'atomic' }> | undefined {
  if (t.kind === 'atomic') return t;
  if (t.kind === 'array') return atomicWithin(t.elem);
  return undefined;
}

export function refuseAtomicDeclaration(
  t: ShaderType | undefined,
  node: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  where: string,
): boolean {
  if (t === undefined) return false;
  const atomic = atomicWithin(t);
  if (atomic === undefined) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    atomic.elem === 'vec2u'
      ? `${authorTypeText(atomic)} lives in storage memory only: declare it inside a storage ` +
          `binding (declare const keys: storage<array<${authorTypeText(atomic)}>, "read_write">), ` +
          `not as ${where}.`
      : `${authorTypeText(atomic)} lives in storage or workgroup memory only: declare it inside a storage ` +
          `binding (declare const counters: storage<array<${authorTypeText(atomic)}>, "read_write">) or a ` +
          `workgroup variable (let tile: workgroup<array<${authorTypeText(atomic)}, 64>>), not as ` +
          `${where}.`,
    TS_CODES.UNSUPPORTED,
  );
  return true;
}

export function refuseBareAtomic(
  t: ShaderType,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (t.kind !== 'atomic' || scope.inAtomicOperand()) return false;
  const text = node.getText(sourceFile);
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${text}" is an ${authorTypeText(t)}: read it with atomicLoad(${text}) and write it with ` +
      `atomicStore(${text}, v) or atomicAdd(${text}, v). An atomic is never read or assigned directly.`,
    TS_CODES.TYPE_MISMATCH,
  );
  return true;
}

const locationRoot = (e: Expr): Expr =>
  e.op === 'index' || e.op === 'member' ? locationRoot(e.base) : e;

export function lowerAtomicCall(
  name: string,
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const sig = ATOMIC_INTRINSICS[name];
  if (sig === undefined) return undefined;
  if (node.arguments.length !== sig.arity) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${name} expects ${sig.arity} argument${sig.arity === 1 ? '' : 's'}, got ${node.arguments.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const locNode = node.arguments[0]!;
  scope.enterAtomicOperand();
  let loc: Expr | undefined;
  try {
    loc = scope.lower.expression(locNode, sourceFile, scope, diagnostics);
  } finally {
    scope.exitAtomicOperand();
  }
  if (!loc) return undefined;
  if (loc.type.kind !== 'atomic') {
    pushDiag(
      diagnostics,
      sourceFile,
      locNode,
      `${name} takes an atomic<u32> or atomic<i32> location (an element of a ` +
        `storage<array<atomic<u32>>>, a field of a storage struct, or a storage<atomic<u32>> ` +
        `binding), got ${authorTypeText(loc.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const wideCall = name === 'atomicStoreMax' || name === 'atomicStoreMin';
  if ((loc.type.elem === 'vec2u') !== wideCall) {
    pushDiag(
      diagnostics,
      sourceFile,
      locNode,
      wideCall
        ? `${name} takes an atomic<vec2u> location (an element of a ` +
            `storage<array<atomic<vec2u>>>, a field of a storage struct, or a storage<atomic<vec2u>> ` +
            `binding), got ${authorTypeText(loc.type)}.`
        : `${name} takes an atomic<u32> or atomic<i32> location, got ${authorTypeText(loc.type)}: ` +
            `an atomic<vec2u> takes atomicStoreMax and atomicStoreMin only.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const root = locationRoot(loc);
  const binding =
    root.op === 'varref' || root.op === 'param' ? scope.resolveIr(root.name) : undefined;
  if (binding !== undefined && !binding.mutable) {
    pushDiag(
      diagnostics,
      sourceFile,
      locNode,
      binding.kind === 'binding'
        ? `${name} needs read_write access to "${binding.name}", which is declared read.` +
            writableRemedy(binding, sourceFile)
        : `${name} needs read_write access to "${binding.name}", which is ` +
            `${readOnlyPhrase(binding.kind)}.`,
      TS_CODES.CONST_ASSIGN,
    );
    return undefined;
  }
  if (!rootedIn(loc, scope, ['storage', 'workgroup'])) {
    pushDiag(
      diagnostics,
      sourceFile,
      locNode,
      `${name}: "${locNode.getText(sourceFile)}" is not in a storage binding or a workgroup ` +
        `variable, the two places an atomic lives.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const elemT = loc.type.elem === 'vec2u' ? vec2uT : loc.type.elem === 'u32' ? u32T : i32T;
  const args: Expr[] = [loc];
  if (sig.arity === 3) {
    for (const [i, what] of [
      [1, 'compare'],
      [2, 'value'],
    ] as const) {
      const argNode = node.arguments[i];
      if (!argNode) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${name} takes the location, the value to compare against and the value to store; ` +
            `got ${String(node.arguments.length)} argument(s).`,
          TS_CODES.ARITY_MISMATCH,
        );
        return undefined;
      }
      let v = scope.lower.expression(argNode, sourceFile, scope, diagnostics);
      if (!v) return undefined;
      v = retargetIntLitCtx(v, argNode, elemT);
      if (typeKey(v.type) !== typeKey(elemT)) {
        pushDiag(
          diagnostics,
          sourceFile,
          argNode,
          `${name} ${what} must be ${authorTypeText(elemT)} to match the ${authorTypeText(loc.type)}, got ` +
            `${authorTypeText(v.type)}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      args.push(v);
    }
    return { op: 'call', type: resultOf(name, args), fn: name, args };
  }
  if (sig.arity === 2) {
    const valueNode = node.arguments[1]!;
    let value = scope.lower.expression(valueNode, sourceFile, scope, diagnostics);
    if (!value) return undefined;
    value = retargetIntLitCtx(value, valueNode, elemT);
    if (typeKey(value.type) !== typeKey(elemT)) {
      pushDiag(
        diagnostics,
        sourceFile,
        valueNode,
        `${name} value must be ${authorTypeText(elemT)} to match the ${authorTypeText(loc.type)}, got ${authorTypeText(value.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    args.push(value);
  }
  return { op: 'call', type: resultOf(name, args), fn: name, args };
}

function resultOf(name: string, args: readonly Expr[]): ShaderType {
  const type = builtinResultType(
    name,
    args.map((a) => a.type),
  );
  if (type === undefined) throw new Error(`${name}: core.def has no row for the checked arguments`);
  return type;
}
