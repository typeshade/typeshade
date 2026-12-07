import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from './attribute-types.js';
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
  value: ts.TypeNode,
  bindings: Bindings,
): { node: ts.TypeNode; text: string } | undefined {
  const read = optionLiteralOf(value, bindings);
  const parts = read.kind === 'tuple' ? read.elements : [value];
  for (const part of parts) {
    if (optionLiteralOf(part, bindings).kind === 'unsupported')
      return { node: part, text: interpolateUnsupportedText(writtenText(part)) };
  }
  return undefined;
}

function blendRefusal(value: ts.TypeNode, bindings: Bindings): string | undefined {
  const read = optionLiteralOf(value, bindings);
  const written = writtenText(value);
  if (read.kind === 'union') return blendUnionText(written);
  if (read.kind === 'unsupported') return blendUnsupportedText(written);
  const numeric = read.kind === 'literal' && ts.isNumericLiteral(read.node.literal);
  return read.kind === 'foreign' || numeric ? undefined : blendOtherText(written);
}

export function blendValueRefused(value: ts.TypeNode, bindings: Bindings): boolean {
  return blendRefusal(value, bindings) !== undefined;
}

export function refuseOptionValues(
  type: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): OptionRefusals {
  if (refuseOptionsObjects(type, sourceFile, diagnostics)) return { any: true, blend: true };
  let any = refuseInvariantValue(type, sourceFile, diagnostics);
  let blend = false;
  let at = type;
  while (isAttributeType(at)) {
    const { value, options } = attributeArgumentsOf(at);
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
        const text = blendRefusal(written, bindings);
        if (text !== undefined) {
          pushDiag(diagnostics, sourceFile, written, text, TS_CODES.ATTRIBUTE_NAME);
          any = true;
          blend = true;
        }
      }
    }
    at = value;
  }
  return { any, blend };
}
