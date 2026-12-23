import type { SourceFile, TypeNode } from 'typescript/ast';
import { isNumericLiteral } from 'typescript/ast/is';
import { attributeArgumentsOf, attributeChainOf } from './attribute-types.js';
import { TS_CODES } from './codes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { refuseInvariantValue } from './invariant-value.js';
import { pushDiag } from './lower/push-diag.js';
import { optionLiteralOf } from './option-value.js';
import { optionsOf } from './options-object/read.js';
import { refuseOptionsObjects } from './options-object/refuse.js';
import type { Bindings } from './options-object/types.js';
import {
  blendOtherText,
  blendUnionText,
  blendUnsupportedText,
  interpolateUnsupportedText,
} from './option-value-texts.js';
import { writtenText } from './written-context.js';

export interface OptionRefusals {
  readonly any: boolean;
  readonly blend: boolean;
}

function interpolateRefusal(
  value: TypeNode,
  bindings: Bindings,
): { node: TypeNode; text: string } | undefined {
  const read = optionLiteralOf(value, bindings);
  const parts = read.kind === 'tuple' ? read.elements : [value];
  for (const part of parts) {
    if (optionLiteralOf(part, bindings).kind === 'unsupported')
      return { node: part, text: interpolateUnsupportedText(writtenText(part)) };
  }
  return undefined;
}

function blendRefusal(value: TypeNode, bindings: Bindings): string | undefined {
  const read = optionLiteralOf(value, bindings);
  const written = writtenText(value);
  if (read.kind === 'union') return blendUnionText(written);
  if (read.kind === 'unsupported') return blendUnsupportedText(written);
  const numeric = read.kind === 'literal' && isNumericLiteral(read.node.literal);
  return read.kind === 'namespaced' || numeric ? undefined : blendOtherText(written);
}

export function refuseOptionValues(
  type: TypeNode | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): OptionRefusals {
  if (refuseOptionsObjects(type, sourceFile, diagnostics)) return { any: true, blend: true };
  let any = refuseInvariantValue(type, sourceFile, diagnostics);
  let blend = false;
  for (const at of attributeChainOf(type)) {
    const { options } = attributeArgumentsOf(at);
    const read = options === undefined ? undefined : optionsOf(options);
    for (const { name, type: written, bindings } of read?.kind === 'members' ? read.members : []) {
      if (written === undefined) continue;
      if (name === 'interpolate') {
        const refusal = interpolateRefusal(written, bindings);
        if (refusal !== undefined) {
          pushDiag(diagnostics, sourceFile, refusal.node, refusal.text, TS_CODES.ATTRIBUTE_NAME);
          any = true;
        }
      }
      if (name === 'blend_src') {
        if (optionLiteralOf(written, bindings).kind === 'namespaced') blend = true;
        const text = blendRefusal(written, bindings);
        if (text !== undefined) {
          pushDiag(diagnostics, sourceFile, written, text, TS_CODES.ATTRIBUTE_NAME);
          any = true;
          blend = true;
        }
      }
    }
  }
  return { any, blend };
}
