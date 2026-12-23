import type { EntityName, Node, SourceFile } from 'typescript/ast';
import { isTypeReferenceNode } from 'typescript/ast/is';
import { isLengthPosition, projectedLength } from '../../compiler/ts/array-limits/length-name.js';
import { isTypeParameterAt } from '../../compiler/ts/array-limits/named-length.js';
import { declarationNamed } from '../../compiler/ts/lower/array-constructor/constant-named.js';
import { recordedLength } from '../../compiler/ts/symbols.js';
import type { Insertion } from '../projection.js';

export function lengthNames(sourceFile: SourceFile): EntityName[] {
  const out: EntityName[] = [];
  const visit = (node: Node): void => {
    if (isTypeReferenceNode(node) && node.typeArguments === undefined && isLengthPosition(node))
      out.push(node.typeName);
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

const PROJECTED = /typeof (\S+) extends never \? 0 : \w+/g;

export const withWrittenLengths = (shown: string): string => shown.replace(PROJECTED, '$1');
