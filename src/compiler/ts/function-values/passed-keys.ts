// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { keyFlow } from '../key-flow.js';
import type { ElasticShape } from '../lower/omitted-arguments.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { otherKeysSentence } from './refused-for-now.js';
import type { FunctionSignature } from './registry.js';

export function passedType(
  param: ShaderType | undefined,
  shape: ElasticShape | undefined,
  index: number,
): ShaderType | undefined {
  const passed = shape?.params?.[index] ?? shape?.rest;
  if (param === undefined || passed === undefined) return param;
  const equal = typeKey(passed) === typeKey(param) && keyFlow(passed, param) === 'equal-ids';
  return equal ? passed : param;
}

export function resultOf(call: Expr, shape: ElasticShape | undefined): Expr {
  const ret = shape?.ret;
  if (ret === undefined || typeKey(ret) !== typeKey(call.type)) return call;
  return keyFlow(call.type, ret) === 'equal-ids' ? { ...call, type: ret } : call;
}

export function readsParameter(decl: FuncDecl, at: number): boolean {
  const name = decl.params[at]?.name;
  if (name === undefined || decl.body.length === 0) return true;
  let reads = false;
  for (const stmt of decl.body) {
    eachStmtExpr(stmt, (slot) =>
      eachExpr(slot, (e) => {
        if ((e.op === 'param' || e.op === 'varref') && e.name === name) reads = true;
      }),
    );
  }
  return reads;
}

export function refuseReorderedKeys(
  passed: readonly ShaderType[],
  taken: FunctionSignature,
  reads: (at: number) => boolean,
  ret: ShaderType | undefined,
  node: Expression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const pairs = taken.params.map(
    (type, i) => [reads(i) ? (passed[i] ?? type) : type, type] as const,
  );
  if (ret !== undefined) pairs.push([taken.ret, ret]);
  const apart = pairs.find(([from, to]) => keyFlow(from, to) === 'other-ids');
  if (apart === undefined) return false;
  const message = otherKeysSentence(...apart);
  diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED));
  return true;
}
