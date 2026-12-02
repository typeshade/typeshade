import ts from 'typescript';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import {
  MAX_LOCATION,
  attributeArgumentsOf,
  isAttributeType,
  locationRefusal,
} from '../attribute-types.js';

export function returnLocationAttr(
  resultType: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): string {
  let at = resultType;
  while (isAttributeType(at)) {
    if ((at.typeName as ts.Identifier).text === 'location') {
      const written = at.typeArguments?.[0];
      const argument =
        written !== undefined && ts.isLiteralTypeNode(written)
          ? (written.literal as ts.Expression)
          : undefined;
      if (argument !== undefined && ts.isNumericLiteral(argument)) {
        const value = Number(argument.text);
        if (Number.isInteger(value) && value >= 0 && value <= MAX_LOCATION)
          return `@location(${String(value)})`;
      }
      const diagnostic = makeDiagnostic(
        sourceFile,
        at,
        locationRefusal(argument),
        TS_CODES.ATTRIBUTE_NAME,
      );
      const repeated = diagnostics.some(
        (d) =>
          d.start === diagnostic.start &&
          d.code === diagnostic.code &&
          d.message === diagnostic.message,
      );
      if (!repeated) diagnostics.push(diagnostic);
      return '@location(0)';
    }
    at = attributeArgumentsOf(at).value;
  }
  return '@location(0)';
}
