import type { Expr } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { keyFlow } from '../key-flow.js';
import type { FunctionSignature } from './registry.js';
import type { OwnTypes } from './state.js';

const isValue = (type: ShaderType): boolean =>
  type.kind === 'scalar' || type.kind === 'vec' || type.kind === 'f64';

export function valuesAhead(
  signature: FunctionSignature,
  scope: LoweringScope,
  lower: (into: TsCompilerDiagnostic[]) => readonly Expr[] | undefined | null,
): readonly Expr[] | null {
  if (signature.rest !== undefined || !signature.params.every(isValue)) return null;
  const said: TsCompilerDiagnostic[] = [];
  const isTyped = (values: readonly Expr[] | undefined | null): boolean =>
    said.length === 0 &&
    values?.every((v, i) => typeKey(v.type) === typeKey(signature.params[i]!)) === true;
  const values = scope.keepingIf(() => lower(said), isTyped);
  return isTyped(values) ? values! : null;
}

export const takesTheIds = (passed: OwnTypes, taken: OwnTypes | undefined): boolean =>
  taken === undefined ||
  taken.params.every((type, i) => {
    const from = passed.params[i];
    return from === undefined || keyFlow(from, type) !== 'other-ids';
  });
