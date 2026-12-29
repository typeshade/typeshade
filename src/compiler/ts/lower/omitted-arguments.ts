// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isOptional } from '../optional.js';
import { isFunctionValue } from '../function-values/registry.js';
import {
  canRunAhead,
  hasEffect,
  isLiteralNode,
  refuseCopiedObject,
  refuseOvertaking,
} from './hoist-order.js';
import { requiredParamCount } from './param-defaults.js';
import { pushDiag } from './push-diag.js';
import { lowerIntoPlace } from './counter-reading.js';
import { lowerReferenceArgument } from './references.js';

export interface ElasticShape {
  readonly params?: readonly ShaderType[];
  readonly ret?: ShaderType | undefined;
  readonly omittable?: readonly boolean[];
  readonly rest?: ShaderType;
}

export const isElastic = (shape: ElasticShape | undefined): boolean =>
  shape !== undefined && (shape.rest !== undefined || shape.omittable?.some(Boolean) === true);

const isObject = (type: ShaderType): boolean =>
  type.kind !== 'scalar' && !isFunctionValue(type) && !isOptional(type);

export const dropsRest = (shape: ElasticShape | undefined, passed: number): boolean =>
  isElastic(shape) || (shape?.params !== undefined && passed <= shape.params.length);

export function takenArguments(
  written: readonly Expression[],
  takes: number,
  shape: ElasticShape | undefined,
): readonly Expression[] {
  return dropsRest(shape, written.length) && written.length > takes
    ? written.slice(0, takes)
    : written;
}

interface ArgumentWriter {
  readonly name: string;
  readonly param: FuncDecl['params'][number];
}

export function writerAmong(
  members: readonly { readonly decl: FuncDecl; readonly leading: number }[],
): (i: number) => ArgumentWriter | undefined {
  return (i) => {
    for (const { decl, leading } of members) {
      const param = decl.params[leading + i];
      if (param?.mode === 'inout') return { name: decl.name, param };
    }
    return undefined;
  };
}

export function hoistedArguments(
  args: readonly Expression[],
  takesLeast: number,
  want: (i: number) => ShaderType | undefined,
  writerOf: (i: number) => ArgumentWriter | undefined,
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): readonly Expr[] | undefined | null {
  const last = args.reduce((found, a, i) => (i >= takesLeast && hasEffect(a) ? i : found), -1);
  if (last < 0) return null;
  if (!canRunAhead(scope)) {
    pushDiag(
      diagnostics,
      sourceFile,
      args[last]!,
      `"${args[last]!.getText(sourceFile)}" has a call or a write in it, and "${shown}" does not take it, ` +
        `so it runs first and its value is dropped: that is not supported yet (change 0162) where this ` +
        `call stands, in a loop's test. Run it in a statement before the call.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const call = args[last]!.parent;
  if (!scope.canHoist() && refuseOvertaking(call, args[last]!, scope, sourceFile, diagnostics)) {
    return undefined;
  }
  const out: Expr[] = [];
  for (const [i, arg] of args.entries()) {
    const writer = writerOf(i);
    const isAhead = i <= last && !isLiteralNode(arg);
    const refusesCopy = (): boolean =>
      isAhead && !scope.canHoist() && refuseCopiedObject(arg, call, scope, sourceFile, diagnostics);
    if (writer !== undefined) {
      if (refusesCopy()) return undefined;
      const place = lowerReferenceArgument(
        arg,
        writer.param,
        writer.name,
        sourceFile,
        scope,
        diagnostics,
      );
      if (place === undefined) return undefined;
      out.push(place);
      continue;
    }
    const value = lowerIntoPlace(arg, want(i), sourceFile, scope, diagnostics);
    if (value === undefined) return undefined;
    if (!isAhead) out.push(value);
    else if (!scope.canHoist() && isObject(value.type)) {
      if (refusesCopy()) return undefined;
      out.push(value);
    } else out.push(scope.hoistTemp('_arg', value, arg));
  }
  return out;
}

export function refuseShortRestCall(
  node: Node,
  passed: number,
  decl: FuncDecl,
  leading: number,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const required = requiredParamCount(decl, leading);
  if (passed >= required) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `This call passes ${String(passed)} argument(s), and the value it calls may hold "${decl.name}", which ` +
      `needs ${String(required)}. A rest parameter fixes no count, and a shader has no undefined ` +
      `to fill the rest: pass every argument that a function held under the type needs.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return true;
}
