import type { SourceFile } from 'typescript/ast';
import { isNoSubstitutionTemplateLiteral, isStringLiteral } from 'typescript/ast/is';
import {
  attributeCallArgumentsOf,
  attributeNameOf,
  attributeSiteOf,
  type Attribute,
} from '../attribute.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { own } from '../own-row.js';

const INTERPOLATE_TYPES: Readonly<Record<string, readonly string[]>> = {
  perspective: ['center', 'centroid', 'sample'],
  linear: ['center', 'centroid', 'sample'],
  flat: ['first', 'either'],
};

export function interpolateAttributeArg(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  attributes: readonly Attribute[],
): string | undefined {
  for (const d of attributes) {
    if (attributeNameOf(d) !== 'interpolate') continue;
    const written = attributeCallArgumentsOf(d);
    if (written === undefined) continue;
    const raw = written.map((a) =>
      isStringLiteral(a) || isNoSubstitutionTemplateLiteral(a) ? a.text : undefined,
    );
    const [type, sampling] = raw;
    if (type === undefined || raw.length > 2 || (raw.length === 2 && sampling === undefined)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          attributeSiteOf(d),
          `interpolate takes a type, and optionally a sampling, as strings: ` +
            `{ interpolate: "flat" } or { interpolate: ["linear", "centroid"] }.`,
          TS_CODES.ATTRIBUTE_NAME,
        ),
      );
      return undefined;
    }
    const samplings = own(INTERPOLATE_TYPES, type);
    if (samplings === undefined) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          attributeSiteOf(d),
          `interpolate type "${type}" is not one WGSL has: ` +
            `${Object.keys(INTERPOLATE_TYPES).join(', ')}.`,
          TS_CODES.ATTRIBUTE_NAME,
        ),
      );
      return undefined;
    }
    if (sampling !== undefined && !samplings.includes(sampling)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          attributeSiteOf(d),
          `interpolate type "${type}" takes the sampling ${samplings.join(' or ')}, ` +
            `not "${sampling}".`,
          TS_CODES.ATTRIBUTE_NAME,
        ),
      );
      return undefined;
    }
    return sampling === undefined ? `@interpolate(${type})` : `@interpolate(${type}, ${sampling})`;
  }
  return undefined;
}
