// Implements: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { keyFlow } from '../key-flow.js';
import { logicalTypeKey as typeKey, optionalInner } from '../optional.js';
import { isFunctionValue } from './registry.js';
import type { Arm } from './value.js';
import { asType } from './widen.js';

const sameType = (a: ShaderType, b: ShaderType): boolean =>
  typeKey(a) === typeKey(b) && keyFlow(a, b) === 'same';

export function withOneResult(
  arms: readonly Arm[],
  ret: ShaderType,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): readonly Arm[] | undefined {
  const first = arms[0]?.call.type;
  const alike = arms.every(({ call }) => sameType(call.type, first!));
  if (alike && !isFunctionValue(optionalInner(ret) ?? ret)) return arms;
  const settled: Arm[] = [];
  for (const { call, setup } of arms) {
    const value: Expr | undefined = asType(call, ret, { node, sourceFile, scope, diagnostics });
    if (value === undefined) return undefined;
    settled.push({ call: value, setup });
  }
  return settled;
}
