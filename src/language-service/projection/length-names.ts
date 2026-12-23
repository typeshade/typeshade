import type { EntityName, Node, SourceFile } from 'typescript/ast';
import { isBlock, isEnumMember, isQualifiedName, isTypeReferenceNode } from 'typescript/ast/is';
import { isLengthPosition, projectedLength } from '../../compiler/ts/array-limits/length-name.js';
import { isTypeParameterAt } from '../../compiler/ts/array-limits/named-length.js';
import { declarationNamed } from '../../compiler/ts/lower/array-constructor/constant-named.js';
import { declaredIn } from '../../compiler/ts/lower/closures.js';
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

function isHiddenByBody(name: EntityName): boolean {
  let first: EntityName = name;
  while (isQualifiedName(first)) first = first.left;
  let inner: Node = name;
  for (let at: Node = name.parent; at !== undefined; inner = at, at = at.parent) {
    const { type, body } = at as { readonly type?: Node; readonly body?: Node };
    if (type !== inner || body === undefined || !isBlock(body)) continue;
    if (declaredIn(body.statements, first.text) !== undefined) return true;
  }
  return false;
}

export function lengthNameInsertions(sourceFile: SourceFile): Insertion[] {
  return lengthNames(sourceFile).flatMap((name) => {
    if (isTypeParameterAt(name)) return [];
    const recorded = recordedLength(sourceFile, name);
    const declared = declarationNamed(name);
    if (recorded === undefined && (declared === undefined || isEnumMember(declared))) return [];
    const { before, after } = isHiddenByBody(name)
      ? { before: '/* ', after: ` */ ${recorded ?? 'number'}` }
      : projectedLength(recorded === 0 ? undefined : recorded);
    return [
      { at: name.getStart(sourceFile), text: before, leads: true },
      { at: name.getEnd(), text: after },
    ];
  });
}

const PROJECTED = /typeof (\S+) extends never \? 0 : \w+/g;

export const withWrittenLengths = (shown: string): string => shown.replace(PROJECTED, '$1');
