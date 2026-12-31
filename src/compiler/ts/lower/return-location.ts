import type {
  Expression,
  Identifier,
  Node,
  SourceFile,
  TypeNode,
  TypeReferenceNode,
} from 'typescript/ast';
import { isLiteralTypeNode, isNumericLiteral } from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import {
  MAX_LOCATION,
  attributeArgumentsOf,
  attributeChainOf,
  builtinNameOf,
  locationRefusal,
  typeAttributesOfType,
} from '../attribute-types.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { interpolateAttributeArg } from '../builtin-check/interpolate.js';
import { checkLocationType } from '../builtin-check/location-type.js';
import { isInvariantTrue } from '../invariant-value.js';
import { optionsOf } from '../options-object/read.js';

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
  at: TypeReferenceNode,
  entryName: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const options = attributeArgumentsOf(at).options;
  const read = options === undefined ? undefined : optionsOf(options);
  for (const { name, member, type } of read?.kind === 'members' ? read.members : []) {
    if (name !== 'blend_src') continue;
    const written = type?.getText(sourceFile) ?? '';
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
  resultType: TypeNode | undefined,
  entryName: string,
  ret: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): string {
  const found: TsCompilerDiagnostic[] = [];
  const spelled = interpolateAttributeArg(
    found,
    sourceFile,
    typeAttributesOfType(resultType, resultType!.parent),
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

const reachesLocation = (type: ShaderType): boolean =>
  type.kind === 'scalar' || type.kind === 'vec' || type.kind === 'mat' || type.kind === 'array';

export function checkReturnLocation(
  at: Node,
  entryName: string,
  ret: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (!reachesLocation(ret)) return;
  const found: TsCompilerDiagnostic[] = [];
  checkLocationType(found, sourceFile, at, entryName, ret);
  for (const diagnostic of found) pushOnce(diagnostics, diagnostic);
}

export function returnLocationAttr(
  resultType: TypeNode | undefined,
  entryName: string,
  ret: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): string {
  for (const at of attributeChainOf(resultType)) {
    if ((at.typeName as Identifier).text === 'location') {
      refuseBlendSource(at, entryName, sourceFile, diagnostics);
      const written = at.typeArguments?.[0];
      const argument =
        written !== undefined && isLiteralTypeNode(written)
          ? (written.literal as Expression)
          : undefined;
      if (argument !== undefined && isNumericLiteral(argument)) {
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
  }
  return '@location(0)';
}

export interface ReturnBuiltin {
  readonly name: string;
  readonly nameNode: TypeNode;
  readonly invariant: boolean;
}

export function returnBuiltinOf(resultType: TypeNode | undefined): ReturnBuiltin | undefined {
  for (const at of attributeChainOf(resultType)) {
    if ((at.typeName as Identifier).text === 'builtin') {
      const name = builtinNameOf(at);
      if (name === undefined) return undefined;
      return {
        name,
        nameNode: at.typeArguments![0]!,
        invariant: isInvariantTrue(attributeArgumentsOf(at).options),
      };
    }
  }
  return undefined;
}
