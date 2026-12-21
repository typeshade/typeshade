import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { WGSL_SPEC_DESCRIPTIONS } from '../../wgsl-spec/descriptions.js';
import { matchOverload } from '../spec-remarks/match-overload.js';
import { parseSpecSignature } from '../spec-remarks/spec-signature.js';

export function specParameterNames(row: CoreDefRow | undefined): readonly string[] | undefined {
  if (row === undefined) return undefined;
  const overloads = WGSL_SPEC_DESCRIPTIONS.functions[row.name];
  const verdict = matchOverload(row, overloads);
  if (verdict.kind === 'none' || overloads === undefined) return undefined;
  return parseSpecSignature(overloads[verdict.overload]!.signature).parameters.map((p) => p.name);
}

export function withSpecName(text: string, declared: string, specification: string | undefined) {
  return specification === undefined || specification === declared
    ? text
    : `${text} WGSL names it \`${specification}\`.`;
}
