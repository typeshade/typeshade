import ts from 'typescript';
import type { DivisionEdit } from '../remedies/contracts.js';
import { onlyConverted } from './converting-readers.js';
import { editedQuotient, type EditType } from './edited-quotient.js';
import { integerOf, provenNonZero } from './number-of.js';
import { readersAgree } from './quotient-readers.js';

export type Role = 'asked' | 'standsIn' | 'offered';

interface TypesFromUse {
  readonly first: EditType;
  readonly second: EditType;
  readonly allowed: readonly EditType[];
}

export interface KeptTypes {
  readonly first: EditType | undefined;
  readonly second: EditType | undefined;
  readonly allowed: readonly EditType[];
  readonly exhausted: boolean;
}

const parsed = (text: string): ts.Expression | undefined => {
  const file = ts.createSourceFile('edit.ts', `(${text});`, ts.ScriptTarget.Latest, true);
  const statement = file.statements[0];
  return statement !== undefined && ts.isExpressionStatement(statement)
    ? statement.expression
    : undefined;
};

export function editKeepsValue(
  node: ts.Expression,
  text: string,
  role: Role = 'asked',
  declared?: EditType,
): boolean {
  const edited = parsed(text);
  const q = edited === undefined ? undefined : editedQuotient(edited, node, declared);
  if (q === undefined || !readersAgree(node, q)) return false;
  const type = q.type ?? 'f32';
  if (role === 'asked' || type === 'f32') return true;
  if (q.reinterprets === 'runtime' || (role === 'standsIn' && q.reinterprets === 'known')) {
    return false;
  }
  return onlyConverted(node, type);
}

export function declarationKeepsQuotient(node: ts.BinaryExpression, type: EditType): boolean {
  if (type === 'f32') return true;
  if (!provenNonZero(node.right)) return false;
  const by = integerOf(node.right);
  return type === 'u32' ? by === undefined || by > 0 : by !== undefined && by !== -1;
}

const DECLARED = /^(?:(?:let|const|static) )?[^ :]+: (i32|u32|f32) = /;

export function divisionEditKeeps(node: ts.BinaryExpression, edit: DivisionEdit): boolean {
  const declared = DECLARED.exec(edit.text)?.[1] as EditType | undefined;
  if (node.operatorToken.kind === ts.SyntaxKind.SlashEqualsToken) {
    return declarationKeepsQuotient(node, declared ?? 'f32');
  }
  return declared === undefined
    ? editKeepsValue(node, edit.change?.text ?? edit.text)
    : editKeepsValue(node, node.getText(), 'asked', declared);
}

export function offeredTypes(
  types: readonly EditType[],
  keeps: (type: EditType, role: Role) => boolean,
): readonly EditType[] {
  const floatFails = types.includes('f32') && !keeps('f32', 'asked');
  return types.filter((t) => keeps(t, floatFails ? 'offered' : 'asked'));
}

export function keptTypes(
  use: TypesFromUse,
  keeps: (type: EditType, role: Role) => boolean,
): KeptTypes {
  const floatFails = use.allowed.includes('f32') && !keeps('f32', 'asked');
  const kept = (t: EditType, standsIn: boolean): EditType | undefined =>
    keeps(t, standsIn ? 'standsIn' : 'asked') ? t : undefined;
  const first = kept(use.first, floatFails);
  const second = kept(use.second, floatFails || use.first === 'f32');
  const allowed = offeredTypes(use.allowed, keeps);
  return {
    first: first ?? second,
    second: second ?? first,
    allowed,
    exhausted:
      allowed.length < use.allowed.length && allowed.every((t) => t === first || t === second),
  };
}
