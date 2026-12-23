import type { SourceFile, TypeNode, TypeReferenceNode } from 'typescript/ast';
import {
  isIdentifier,
  isLiteralTypeNode,
  isNumericLiteral,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';

export const GROUP_ARGUMENT_REFUSAL =
  'group<G, T> takes a whole number from 0 and a binding type. ' +
  'Write "declare const obj: group<1, uniform<Obj>>".';

export const GROUP_LARGEST = 2147483647;

export const GROUP_RANGE_REFUSAL =
  `group<G, T> takes G up to ${GROUP_LARGEST}, the largest i32. ` +
  'Write "declare const obj: group<1, uniform<Obj>>".';

export function isGroupType(type: TypeNode | undefined): type is TypeReferenceNode {
  return (
    type !== undefined &&
    isTypeReferenceNode(type) &&
    isIdentifier(type.typeName) &&
    type.typeName.text === 'group'
  );
}

export interface GroupedType {
  readonly group: number;
  readonly type: TypeNode;
}

export function unwrapGroup(
  name: string,
  type: TypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): GroupedType | 'refused' | undefined {
  if (!isGroupType(type)) return undefined;
  const [first, inner, ...rest] = type.typeArguments ?? [];
  const literal = first !== undefined && isLiteralTypeNode(first) ? first.literal : undefined;
  if (
    first === undefined ||
    inner === undefined ||
    rest.length > 0 ||
    literal === undefined ||
    !isNumericLiteral(literal) ||
    !/^\d+$/.test(literal.text)
  ) {
    diagnostics.push(
      makeDiagnostic(sourceFile, type, GROUP_ARGUMENT_REFUSAL, TS_CODES.ATTRIBUTE_NAME),
    );
    return 'refused';
  }
  if (isGroupType(inner)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        inner,
        `"${name}" is marked with group<…> twice.`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
    return 'refused';
  }
  const group = Number(literal.text);
  if (group > GROUP_LARGEST) {
    diagnostics.push(
      makeDiagnostic(sourceFile, first, GROUP_RANGE_REFUSAL, TS_CODES.ATTRIBUTE_NAME),
    );
    return 'refused';
  }
  return { group, type: inner };
}
