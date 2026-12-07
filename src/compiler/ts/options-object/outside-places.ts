// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';
import { STAGE_ATTRIBUTES, attributeNameOf } from '../builtin-check.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { writtenText } from '../written-context.js';
import { declarationOf } from './declared.js';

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

function holderOf(node: ts.Node): ts.Node {
  let at = node;
  while (
    at.parent !== undefined &&
    !ts.isSourceFile(at.parent) &&
    !ts.isFunctionDeclaration(at) &&
    !ts.isClassElement(at) &&
    !ts.isTypeElement(at) &&
    !ts.isVariableStatement(at)
  )
    at = at.parent;
  return at;
}

function genericOf(outer: ts.Node, sourceFile: ts.SourceFile): ts.Node {
  const at = outer.parent;
  if (!ts.isTypeReferenceNode(at) || !ts.isIdentifier(at.typeName)) return outer;
  return declarationOf(sourceFile, at.typeName.text) ?? outer;
}

export function refuseOptionsOutsidePlaces(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const errors = diagnostics.filter((d) => d.category === 'error');
  const inside =
    (node: ts.Node) =>
    (d: TsCompilerDiagnostic): boolean =>
      d.start >= node.getStart(sourceFile) && d.start < node.getEnd();
  const refused = (holder: ts.Node): boolean => errors.some(inside(holder));
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node) && isAttributeType(node)) {
      const options = attributeArgumentsOf(node).options;
      let outer: ts.Node = node;
      while (
        ts.isParenthesizedTypeNode(outer.parent) ||
        (ts.isTypeReferenceNode(outer.parent) && isAttributeType(outer.parent))
      )
        outer = outer.parent;
      if (
        options !== undefined &&
        !standsAtPlace(outer as ts.TypeNode) &&
        !refused(holderOf(outer)) &&
        !refused(genericOf(outer, sourceFile))
      ) {
        pushDiag(
          diagnostics,
          sourceFile,
          options,
          `"${writtenText(options)}" is written where no entry input or output stands, and ` +
            `options mark an entry's input or output. Write them on an entry's parameter, ` +
            `result or struct field, or remove them.`,
          TS_CODES.ATTRIBUTE_NAME,
        );
        for (let i = diagnostics.length - 2; i >= 0; i--)
          if (diagnostics[i]!.category === 'warning' && inside(node)(diagnostics[i]!))
            diagnostics.splice(i, 1);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}
