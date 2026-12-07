import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from './attribute-types.js';
import { TS_CODES } from './codes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { refuseInvariantValue } from './invariant-value.js';
import { pushDiag } from './lower/push-diag.js';
import { optionNameOf } from './option-member.js';
import { optionLiteralOf } from './option-value.js';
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

function interpolateRefusal(value: ts.TypeNode): { node: ts.TypeNode; text: string } | undefined {
  const read = optionLiteralOf(value);
  const parts = read.kind === 'tuple' ? read.elements : [value];
  for (const part of parts) {
    if (optionLiteralOf(part).kind === 'unsupported')
      return { node: part, text: interpolateUnsupportedText(writtenText(part)) };
  }
  return undefined;
}

function blendRefusal(value: ts.TypeNode): string | undefined {
  const read = optionLiteralOf(value);
  const written = writtenText(value);
  if (read.kind === 'union') return blendUnionText(written);
  if (read.kind === 'unsupported') return blendUnsupportedText(written);
  const numeric = read.kind === 'literal' && ts.isNumericLiteral(read.node.literal);
  return read.kind === 'foreign' || numeric ? undefined : blendOtherText(written);
}

export function blendValueRefused(value: ts.TypeNode): boolean {
  return blendRefusal(value) !== undefined;
}

export function refuseOptionValues(
  type: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): OptionRefusals {
  let any = refuseInvariantValue(type, sourceFile, diagnostics);
  let blend = false;
  let at = type;
  while (isAttributeType(at)) {
    const { value, options } = attributeArgumentsOf(at);
    for (const member of options !== undefined && ts.isTypeLiteralNode(options)
      ? options.members
      : []) {
      const name = optionNameOf(member);
      const written = (member as ts.PropertySignature).type;
      if (written === undefined) continue;
      if (name === 'interpolate') {
        const refusal = interpolateRefusal(written);
        if (refusal !== undefined) {
          pushDiag(diagnostics, sourceFile, refusal.node, refusal.text, TS_CODES.ATTRIBUTE_NAME);
          any = true;
        }
      }
      if (name === 'blend_src') {
        const text = blendRefusal(written);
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
