import type { EntityName, Node, SourceFile } from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import { projectedLength } from '../../compiler/ts/array-limits/length-name.js';
import { isTypeParameterAt } from '../../compiler/ts/array-limits/named-length.js';
import { declarationNamed } from '../../compiler/ts/lower/array-constructor/constant-named.js';
import { recordedLength } from '../../compiler/ts/symbols.js';
import type { Insertion } from '../projection.js';

export function lengthNames(sourceFile: SourceFile): EntityName[] {
  const out: EntityName[] = [];
  const visit = (node: Node): void => {
    if (
      isTypeReferenceNode(node) &&
      isIdentifier(node.typeName) &&
      node.typeName.text === 'array'
    ) {
      const length = node.typeArguments?.[1];
      if (length && isTypeReferenceNode(length) && length.typeArguments === undefined)
        out.push(length.typeName);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export function lengthNameInsertions(sourceFile: SourceFile): Insertion[] {
  return lengthNames(sourceFile).flatMap((name) => {
    if (isTypeParameterAt(name)) return [];
    const recorded = recordedLength(sourceFile, name);
    if (recorded === undefined && declarationNamed(name) === undefined) return [];
    const { before, after } = projectedLength(recorded === 0 ? undefined : recorded);
    return [
      { at: name.getStart(sourceFile), text: before, leads: true },
      { at: name.getEnd(), text: after },
    ];
  });
}
