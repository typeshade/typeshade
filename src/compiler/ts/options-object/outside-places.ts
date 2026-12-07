// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';
import { STAGE_ATTRIBUTES, attributeNameOf } from '../builtin-check.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { writtenText } from '../written-context.js';

function isEntry(fn: ts.FunctionDeclaration): boolean {
  return (fn.modifiers ?? []).some(
    (m) => ts.isDecorator(m) && STAGE_ATTRIBUTES.includes(attributeNameOf(m) ?? ''),
  );
}

function standsAtPlace(outer: ts.TypeNode): boolean {
  const at = outer.parent;
  if (ts.isTypeAliasDeclaration(at)) return true;
  if (ts.isPropertyDeclaration(at) || ts.isPropertySignature(at)) return true;
  if (ts.isParameter(at)) return 'body' in at.parent;
  return ts.isFunctionDeclaration(at) && at.type === outer && isEntry(at);
}

export function refuseOptionsOutsidePlaces(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node) && isAttributeType(node)) {
      const options = attributeArgumentsOf(node).options;
      let outer: ts.Node = node;
      while (
        ts.isParenthesizedTypeNode(outer.parent) ||
        (ts.isTypeReferenceNode(outer.parent) && isAttributeType(outer.parent))
      )
        outer = outer.parent;
      if (options !== undefined && !standsAtPlace(outer as ts.TypeNode)) {
        pushDiag(
          diagnostics,
          sourceFile,
          options,
          `"${writtenText(options)}" is written where no entry input or output stands, and ` +
            `options mark an entry's input or output. Write them on an entry's parameter, ` +
            `result or struct field, or remove them.`,
          TS_CODES.ATTRIBUTE_NAME,
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}
