// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import type {
  FunctionDeclaration,
  Identifier,
  Node,
  SourceFile,
  TypeNode,
  TypeReferenceNode,
} from 'typescript/ast';
import {
  isClassElement,
  isDecorator,
  isFunctionDeclaration,
  isFunctionLikeDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isParenthesizedTypeNode,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isTypeElement,
  isTypeReferenceNode,
  isVariableStatement,
} from 'typescript/ast/is';
import { attributeArgumentsOf, attributeChainOf, isAttributeType } from '../attribute-types.js';
import { aliasTargetsOf } from '../type-map/alias-targets.js';
import { attributeNameOf } from '../attribute.js';
import { STAGE_ATTRIBUTES } from '../builtin-check.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { writtenText } from '../written-context.js';
import { declarationOf } from './declared.js';

function isEntry(fn: FunctionDeclaration): boolean {
  return (fn.modifiers ?? []).some(
    (m) => isDecorator(m) && STAGE_ATTRIBUTES.includes(attributeNameOf(m) ?? ''),
  );
}

function standsAtPlace(outer: TypeNode): boolean {
  const at = outer.parent;
  if (isTypeAliasDeclaration(at)) return true;
  if (isPropertyDeclaration(at) || isPropertySignatureDeclaration(at)) return true;
  if (isParameterDeclaration(at)) return isFunctionLikeDeclaration(at.parent);
  return isFunctionDeclaration(at) && at.type === outer && isEntry(at);
}

function holderOf(node: Node): Node {
  let at = node;
  while (
    at.parent !== undefined &&
    !isSourceFile(at.parent) &&
    !isFunctionDeclaration(at) &&
    !isClassElement(at) &&
    !isTypeElement(at) &&
    !isVariableStatement(at)
  )
    at = at.parent;
  return at;
}

function genericOf(outer: Node, sourceFile: SourceFile): Node {
  const at = outer.parent;
  if (!isTypeReferenceNode(at) || !isIdentifier(at.typeName)) return outer;
  return declarationOf(sourceFile, at.typeName.text) ?? outer;
}

function outerOf(node: TypeNode): TypeNode {
  let outer: Node = node;
  while (
    isParenthesizedTypeNode(outer.parent) ||
    (isTypeReferenceNode(outer.parent) && isAttributeType(outer.parent))
  )
    outer = outer.parent;
  return outer as TypeNode;
}

function isAliasReference(
  node: TypeReferenceNode,
  aliases: ReadonlyMap<string, TypeNode>,
): node is TypeReferenceNode & { typeName: Identifier } {
  return (
    isIdentifier(node.typeName) &&
    node.typeArguments === undefined &&
    aliases.has(node.typeName.text)
  );
}

function aliasHoldersOf(
  node: TypeReferenceNode,
  sourceFile: SourceFile,
  aliases: ReadonlyMap<string, TypeNode>,
): readonly Node[] {
  const holders: Node[] = attributeChainOf(node).map(holderOf);
  const seen = new Set<string>();
  let at: TypeNode | undefined = node;
  while (at !== undefined && isTypeReferenceNode(at) && isAliasReference(at, aliases)) {
    const name = at.typeName.text;
    if (seen.has(name)) break;
    seen.add(name);
    const declaration = declarationOf(sourceFile, name);
    if (declaration !== undefined) holders.push(declaration);
    at = aliases.get(name);
  }
  return holders;
}

function mayCarryOptions(node: TypeNode, aliases: ReadonlyMap<string, TypeNode>): boolean {
  const seen = new Set<string>();
  let at: TypeNode | undefined = node;
  while (at !== undefined && isTypeReferenceNode(at)) {
    const reference: TypeReferenceNode = at;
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

function aliasOptionsOf(node: TypeReferenceNode): TypeNode | undefined {
  return attributeChainOf(node)
    .map((ref) => attributeArgumentsOf(ref).options)
    .find((options) => options !== undefined);
}

export function refuseOptionsOutsidePlaces(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const errors = diagnostics.filter((d) => d.category === 'error');
  const inside =
    (node: Node) =>
    (d: TsCompilerDiagnostic): boolean =>
      d.start >= node.getStart(sourceFile) && d.start < node.getEnd();
  const refused = (holder: Node): boolean => errors.some(inside(holder));
  const aliases = aliasTargetsOf(sourceFile);
  const visit = (node: Node): void => {
    if (isTypeReferenceNode(node) && isAliasReference(node, aliases)) {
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
    if (isTypeReferenceNode(node) && isAttributeType(node)) {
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
    node.forEachChild(visit);
  };
  visit(sourceFile);
}
