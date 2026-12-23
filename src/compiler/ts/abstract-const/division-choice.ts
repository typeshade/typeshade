import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression } from 'typescript/ast';
import { isIdentifier, isVariableDeclaration } from 'typescript/ast/is';
import type { DivisionEdit } from '../remedies/contracts.js';
import { onlyConverted } from './converting-readers.js';
import { declarationOf } from './declaration-of.js';
import { editedQuotient, parsedEdit, runtime, type EditType } from './edited-quotient.js';
import { integerOf, provenNonZero } from './number-of.js';
import { readersAgree } from './quotient-readers.js';
import { usesOf } from './uses-of.js';
import { skipParenNodes } from './written-syntax.js';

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

export function editKeepsValue(
  node: Expression,
  text: string,
  role: Role = 'asked',
  declared?: EditType,
): boolean {
  const edited = parsedEdit(text);
  const q = edited === undefined ? undefined : editedQuotient(edited, node, declared);
  if (q === undefined || !readersAgree(node, q)) return false;
  const type = q.type ?? 'f32';
  if (role === 'asked' || type === 'f32') return true;
  if (q.reinterprets === 'runtime' || (role === 'standsIn' && q.reinterprets === 'known')) {
    return false;
  }
  return onlyConverted(node, type);
}

function readersOfTargetAgree(target: Expression, type: 'i32' | 'u32'): boolean {
  const name = skipParenNodes(target);
  const held = isIdentifier(name) ? declarationOf(name.text, name) : undefined;
  if (held === undefined || !isVariableDeclaration(held)) return true;
  const quotient = { ...runtime(type), truncates: true };
  return usesOf(held).every((id) => readersAgree(id, quotient));
}

export function declarationKeepsQuotient(node: BinaryExpression, type: EditType): boolean {
  if (type === 'f32') return true;
  if (!provenNonZero(node.right) || !readersOfTargetAgree(node.left, type)) return false;
  const by = integerOf(node.right);
  return type === 'u32' ? by === undefined || by > 0 : by !== undefined && by !== -1;
}

const DECLARED = /^(?:(?:let|const|static) )?[^ :]+: (i32|u32|f32) = /;

export function divisionEditKeeps(node: BinaryExpression, edit: DivisionEdit): boolean {
  const declared = DECLARED.exec(edit.text)?.[1] as EditType | undefined;
  if (node.operatorToken.kind === SyntaxKind.SlashEqualsToken) {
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
