import ts from 'typescript';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import {
  MAX_LOCATION,
  attributeArgumentsOf,
  builtinNameOf,
  isAttributeType,
  locationRefusal,
  typeDecoratorsOfType,
} from '../attribute-types.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { interpolateDecoratorArg } from '../builtin-check.js';
import { checkLocationType } from '../builtin-check/location-type.js';

function pushOnce(diagnostics: TsCompilerDiagnostic[], diagnostic: TsCompilerDiagnostic): void {
  const repeated = diagnostics.some(
    (d) =>
      d.start === diagnostic.start &&
      d.code === diagnostic.code &&
      d.message === diagnostic.message,
  );
  if (!repeated) diagnostics.push(diagnostic);
}

function refuseBlendSource(
  at: ts.TypeReferenceNode,
  entryName: string,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const options = attributeArgumentsOf(at).options;
  if (options === undefined || !ts.isTypeLiteralNode(options)) return;
  for (const member of options.members) {
    if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name)) continue;
    if (member.name.text !== 'blend_src') continue;
    const written = member.type?.getText(sourceFile) ?? '';
    pushOnce(
      diagnostics,
      makeDiagnostic(
        sourceFile,
        member,
        `The result of "${entryName}" writes { blend_src: ${written} }; a dual-source blend ` +
          `mixes two colours, so both sit at the same location<…>. Return a struct that ` +
          `declares { blend_src: 0 } and { blend_src: 1 }.`,
        TS_CODES.ATTRIBUTE_NAME,
      ),
    );
  }
}

function returnInterpolate(
  resultType: ts.TypeNode | undefined,
  entryName: string,
  ret: ShaderType,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): string {
  const found: TsCompilerDiagnostic[] = [];
  const spelled = interpolateDecoratorArg(
    found,
    sourceFile,
    typeDecoratorsOfType(resultType, resultType!.parent),
  );
  if (spelled !== undefined)
    checkLocationType(
      found,
      sourceFile,
      resultType!,
      entryName,
      ret,
      spelled.slice('@interpolate('.length, -1),
    );
  for (const diagnostic of found) pushOnce(diagnostics, diagnostic);
  return spelled === undefined ? '' : ` ${spelled}`;
}

export function returnLocationAttr(
  resultType: ts.TypeNode | undefined,
  entryName: string,
  ret: ShaderType,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): string {
  let at = resultType;
  while (isAttributeType(at)) {
    if ((at.typeName as ts.Identifier).text === 'location') {
      refuseBlendSource(at, entryName, sourceFile, diagnostics);
      const written = at.typeArguments?.[0];
      const argument =
        written !== undefined && ts.isLiteralTypeNode(written)
          ? (written.literal as ts.Expression)
          : undefined;
      if (argument !== undefined && ts.isNumericLiteral(argument)) {
        const value = Number(argument.text);
        if (Number.isInteger(value) && value >= 0 && value <= MAX_LOCATION)
          return `@location(${String(value)})${returnInterpolate(resultType, entryName, ret, sourceFile, diagnostics)}`;
      }
      const diagnostic = makeDiagnostic(
        sourceFile,
        at,
        locationRefusal(argument),
        TS_CODES.ATTRIBUTE_NAME,
      );
      pushOnce(diagnostics, diagnostic);
      return `@location(0)${returnInterpolate(resultType, entryName, ret, sourceFile, diagnostics)}`;
    }
    at = attributeArgumentsOf(at).value;
  }
  return '@location(0)';
}

export interface ReturnBuiltin {
  readonly name: string;
  readonly nameNode: ts.TypeNode;
  readonly invariant: boolean;
}

export function isInvariantTrue(options: ts.TypeNode | undefined): boolean {
  if (options === undefined || !ts.isTypeLiteralNode(options)) return false;
  return options.members.some(
    (m) =>
      ts.isPropertySignature(m) &&
      ts.isIdentifier(m.name) &&
      m.name.text === 'invariant' &&
      m.type !== undefined &&
      ts.isLiteralTypeNode(m.type) &&
      m.type.literal.kind === ts.SyntaxKind.TrueKeyword,
  );
}

export function returnBuiltinOf(resultType: ts.TypeNode | undefined): ReturnBuiltin | undefined {
  let at = resultType;
  while (isAttributeType(at)) {
    if ((at.typeName as ts.Identifier).text === 'builtin') {
      const name = builtinNameOf(at);
      if (name === undefined) return undefined;
      return {
        name,
        nameNode: at.typeArguments![0]!,
        invariant: isInvariantTrue(attributeArgumentsOf(at).options),
      };
    }
    at = attributeArgumentsOf(at).value;
  }
  return undefined;
}
