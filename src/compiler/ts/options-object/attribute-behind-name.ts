// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from '../attribute-types.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from '../lower/push-diag.js';
import { writtenText } from '../written-context.js';
import { declarationOf } from './declared.js';
import { isEntry } from './outside-places.js';

const MAX_HOPS = 32;

function attributeBehind(type: ts.TypeNode | undefined): ts.TypeReferenceNode | undefined {
  let at = type;
  for (let hops = 0; at !== undefined && hops < MAX_HOPS; hops++) {
    while (ts.isParenthesizedTypeNode(at)) at = at.type;
    if (isAttributeType(at)) return hops > 0 ? at : undefined;
    if (!ts.isTypeReferenceNode(at) || !ts.isIdentifier(at.typeName)) return undefined;
    if (at.typeArguments !== undefined) return undefined;
    const declaration = declarationOf(at.getSourceFile(), at.typeName.text);
    at =
      declaration !== undefined && ts.isTypeAliasDeclaration(declaration)
        ? declaration.type
        : undefined;
  }
  return undefined;
}

function entryIoTypes(node: ts.Node): readonly (ts.TypeNode | undefined)[] {
  if (ts.isPropertyDeclaration(node) || ts.isPropertySignature(node)) return [node.type];
  if (!ts.isFunctionDeclaration(node) || !isEntry(node)) return [];
  return [node.type, ...node.parameters.map((p) => p.type)];
}

export function refuseAttributeBehindName(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const visit = (node: ts.Node): void => {
    for (const type of entryIoTypes(node)) {
      const target = attributeBehind(type);
      if (target === undefined) continue;
      const site = attributeArgumentsOf(target).options ?? target;
      const start = site.getStart(sourceFile);
      if (diagnostics.some((d) => d.start === start && d.code === TS_CODES.ATTRIBUTE_NAME))
        continue;
      const written = writtenText(target);
      pushDiag(
        diagnostics,
        sourceFile,
        site,
        `"${writtenText(type!)}" names ${written}, and an attribute type behind a name is not ` +
          `supported yet at an entry's input, output or struct field. Write the attribute type ` +
          `in place: ${written}.`,
        TS_CODES.ATTRIBUTE_NAME,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}
