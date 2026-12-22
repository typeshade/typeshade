// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import type { SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier, isParenthesizedTypeNode, isTypeReferenceNode } from 'typescript/ast/is';
import { attributeArgumentsOf, attributeChainOf } from '../attribute-types.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { fileDeclaresType, isLibraryTypeName, unknownTypeSentence } from '../type-map.js';
import { namesInScope } from '../unknown-names.js';
import { writtenText } from '../written-context.js';
import { declarationOf } from './declared.js';
import { optionsOf } from './read.js';
import type { OptionsRefusal } from './types.js';
import { UTILITY_TYPES } from './utility-types.js';

export function optionsRefusalText(written: string, refusal: OptionsRefusal): string {
  if (refusal.kind === 'undeclared' && isLibraryTypeName(refusal.name))
    return optionsRefusalText(written, { kind: 'notObject' });
  if (refusal.kind === 'union') {
    return (
      `"${written}" is a union of option types, which is more than one set of options. ` +
      'A union does not say which set the program means. Write one set of options.'
    );
  }
  if (refusal.kind === 'key') {
    return (
      `"${written}" stands where options stand, and "${refusal.key}" is not an option. ` +
      `The options are interpolate, invariant and blend_src. Remove "${refusal.key}".`
    );
  }
  if (refusal.kind === 'twice') {
    return `"${written}" gives ${refusal.key} twice, and one option has one member. Write the option once.`;
  }
  if (refusal.kind === 'conflict') {
    return (
      `"${written}" gives ${refusal.key} two values, ${writtenText(refusal.first)} and ` +
      `${writtenText(refusal.second)}, so no value is both. Write the option once.`
    );
  }
  if (refusal.kind === 'notObject') {
    return (
      `"${written}" stands where options stand, and it is not an object type. ` +
      'Write the options as an object type: { interpolate: "flat" }.'
    );
  }
  return (
    `"${written}" stands where options stand, which is not supported yet. Write the options ` +
    'in place, or as a type alias or an interface of option names: { interpolate: "flat" }.'
  );
}

function refuseUnknownName(
  options: TypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  let at = options;
  while (isParenthesizedTypeNode(at)) at = at.type;
  if (!isTypeReferenceNode(at) || !isIdentifier(at.typeName)) return false;
  const name = at.typeName.text;
  const unknown =
    at.typeArguments === undefined &&
    declarationOf(sourceFile, name) === undefined &&
    !UTILITY_TYPES.has(name) &&
    !isLibraryTypeName(name) &&
    !fileDeclaresType(at, name, sourceFile);
  if (!unknown) return false;
  const sentence = unknownTypeSentence(name, namesInScope(at, 'type'));
  pushDiag(diagnostics, sourceFile, at.typeName, sentence, TS_CODES.UNKNOWN_TYPE);
  return true;
}

export function refuseOptionsObjects(
  type: TypeNode | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  let refused = false;
  for (const at of attributeChainOf(type)) {
    const { options } = attributeArgumentsOf(at);
    const reported = options !== undefined && refuseUnknownName(options, sourceFile, diagnostics);
    const read = options === undefined ? undefined : optionsOf(options);
    if (reported) {
      refused = true;
    } else if (options !== undefined && read?.kind === 'refused') {
      const text = optionsRefusalText(writtenText(options), read.refusal);
      pushDiag(diagnostics, sourceFile, options, text, TS_CODES.ATTRIBUTE_NAME);
      refused = true;
    }
  }
  return refused;
}
