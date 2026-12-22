import type { Identifier, SourceFile, TypeNode, TypeReferenceNode } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import { attributeArgumentsOf, attributeChainOf, builtinNameOf } from '../../attribute-types.js';
import { checkBuiltinStage, checkBuiltinType } from '../../builtin-check.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  BLEND_SRC_ON_BUILTIN,
  INTERPOLATE_ON_BUILTIN_RESULT,
  INVARIANT_SENTENCE,
} from '../../structs/io-place-messages.js';
import { isInvariantTrue } from '../../invariant-value.js';
import { refuseOptionValues } from '../../option-values.js';
import { optionsOf } from '../../options-object/read.js';
import { pushDiag } from '../push-diag.js';

function firstWrittenAttribute(resultType: TypeNode): TypeReferenceNode | undefined {
  return attributeChainOf(resultType).find((at) => {
    const name = (at.typeName as Identifier).text;
    return name === 'location' || name === 'builtin';
  });
}

const BUILTIN_OPTION_SENTENCES: Readonly<Record<string, string>> = {
  interpolate: INTERPOLATE_ON_BUILTIN_RESULT,
  blend_src: BLEND_SRC_ON_BUILTIN,
};

function refuseBuiltinOptions(
  written: TypeReferenceNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const options = attributeArgumentsOf(written).options;
  const read = options === undefined ? undefined : optionsOf(options);
  let refused = false;
  for (const { name, member } of read?.kind === 'members' ? read.members : []) {
    const sentence = BUILTIN_OPTION_SENTENCES[name];
    if (sentence === undefined) continue;
    pushDiag(diagnostics, sourceFile, member, sentence, TS_CODES.STRUCT_FIELD);
    refused = true;
  }
  return refused;
}

export function refuseBareResultAttribute(
  resultType: TypeNode | undefined,
  stage: 'vertex' | 'fragment' | 'compute' | undefined,
  entryName: string,
  ret: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (resultType === undefined || (stage !== 'vertex' && stage !== 'fragment')) return false;
  if (refuseOptionValues(resultType, sourceFile, diagnostics).any) return true;
  const written = firstWrittenAttribute(resultType);
  if (written === undefined) return false;
  const kind = (written.typeName as Identifier).text;
  const number = written.typeArguments?.[0];
  if (stage === 'vertex' && kind === 'location' && number !== undefined) {
    const shown = number.getText(sourceFile);
    const inPlace = `location<${shown}, …>`;
    const writtenAs =
      resultType === written ? inPlace : `${resultType.getText(sourceFile)}, which is ${inPlace}`;
    pushDiag(
      diagnostics,
      sourceFile,
      resultType,
      `"${entryName}" is a vertex entry, so it returns the position, and a value is the ` +
        `position or a location, never both. The result is written ${writtenAs}. ` +
        `Return a vec4 for the position, or a struct with a field typed builtin<"position"> ` +
        `and a field typed location<${shown}, ${authorTypeText(ret)}>.`,
      TS_CODES.FUNCTION_SHAPE,
    );
    return true;
  }
  const name = kind === 'builtin' ? builtinNameOf(written) : undefined;
  if (name === 'position' && refuseBuiltinOptions(written, sourceFile, diagnostics)) return true;
  let optionsRefused = false;
  if (stage === 'fragment' && name !== undefined) {
    const before = diagnostics.length;
    checkBuiltinStage(diagnostics, sourceFile, resultType, name, 'fragment', 'output');
    if (diagnostics.length > before) return true;
    checkBuiltinType(diagnostics, sourceFile, written.typeArguments![0]!, name, ret);
    if (diagnostics.length > before) return true;
    optionsRefused = refuseBuiltinOptions(written, sourceFile, diagnostics);
  }
  if (stage === 'fragment' && isInvariantTrue(attributeArgumentsOf(written).options)) {
    pushDiag(diagnostics, sourceFile, resultType, INVARIANT_SENTENCE, TS_CODES.STRUCT_FIELD);
    return true;
  }
  return optionsRefused;
}
