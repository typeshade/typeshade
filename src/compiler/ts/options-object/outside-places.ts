// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import { ts } from '../api/index.js';
import { attributeArgumentsOf, attributeChainOf, isAttributeType } from '../attribute-types.js';
import { aliasTargetsOf } from '../type-map/alias-targets.js';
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

function outerOf(node: ts.TypeNode): ts.TypeNode {
  let outer: ts.Node = node;
  while (
    ts.isParenthesizedTypeNode(outer.parent) ||
    (ts.isTypeReferenceNode(outer.parent) && isAttributeType(outer.parent))
  )
    outer = outer.parent;
  return outer as ts.TypeNode;
}

function isAliasReference(
  node: ts.TypeReferenceNode,
  aliases: ReadonlyMap<string, ts.TypeNode>,
): node is ts.TypeReferenceNode & { typeName: ts.Identifier } {
  return (
    ts.isIdentifier(node.typeName) &&
    node.typeArguments === undefined &&
    aliases.has(node.typeName.text)
  );
}

function aliasHoldersOf(
  node: ts.TypeReferenceNode,
  sourceFile: ts.SourceFile,
  aliases: ReadonlyMap<string, ts.TypeNode>,
): readonly ts.Node[] {
  const holders: ts.Node[] = attributeChainOf(node).map(holderOf);
  const seen = new Set<string>();
  let at: ts.TypeNode | undefined = node;
  while (at !== undefined && ts.isTypeReferenceNode(at) && isAliasReference(at, aliases)) {
    const name = at.typeName.text;
    if (seen.has(name)) break;
    seen.add(name);
    const declaration = declarationOf(sourceFile, name);
    if (declaration !== undefined) holders.push(declaration);
    at = aliases.get(name);
  }
  return holders;
}

function mayCarryOptions(node: ts.TypeNode, aliases: ReadonlyMap<string, ts.TypeNode>): boolean {
  const seen = new Set<string>();
  let at: ts.TypeNode | undefined = node;
  while (at !== undefined && ts.isTypeReferenceNode(at)) {
    const reference: ts.TypeReferenceNode = at;
    const attribute = isAttributeType(reference) ? reference : undefined;
    if (attribute !== undefined) {
      const arguments_ = attributeArgumentsOf(attribute);
      if (arguments_.options !== undefined) return true;
      at = arguments_.value;
    } else if (isAliasReference(reference, aliases) && !seen.has(reference.typeName.text)) {
      seen.add(reference.typeName.text);
      at = aliases.get(reference.typeName.text);
    } else return false;
  }
  return false;
}

function aliasOptionsOf(node: ts.TypeReferenceNode): ts.TypeNode | undefined {
  return attributeChainOf(node)
    .map((ref) => attributeArgumentsOf(ref).options)
    .find((options) => options !== undefined);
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
  const aliases = aliasTargetsOf(sourceFile);
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node) && isAliasReference(node, aliases)) {
      const outer = outerOf(node);
      const options =
        standsAtPlace(outer) || !mayCarryOptions(node, aliases) ? undefined : aliasOptionsOf(node);
      if (
        options !== undefined &&
        !refused(holderOf(outer)) &&
        !refused(genericOf(outer, sourceFile)) &&
        !aliasHoldersOf(node, sourceFile, aliases).some(refused)
      ) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `"${writtenText(options)}", the options of ${writtenText(node)}, are written where no ` +
            `entry input or output stands, and options mark an entry's input or output. Write ` +
            `${writtenText(node)} on an entry's parameter, result or struct field, or use a type ` +
            `with no options.`,
          TS_CODES.ATTRIBUTE_NAME,
        );
      }
    }
    if (ts.isTypeReferenceNode(node) && isAttributeType(node)) {
      const options = attributeArgumentsOf(node).options;
      const outer = outerOf(node);
      if (
        options !== undefined &&
        !standsAtPlace(outer) &&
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
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}
