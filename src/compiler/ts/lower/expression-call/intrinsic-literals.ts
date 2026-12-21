import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression } from 'typescript/ast';
import {
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import { f32T, i32T, isF64, u32T, type ShaderType } from '../../../../core/ir/types.js';
import { isAbstractRead } from '../../abstract-const.js';
import {
  isIntegerLiteralTree,
  isKindlessBitwise,
  retargetIntLit,
  retargetIntLitCtx,
} from '../../lit-coerce.js';
import { literalPeerType } from '../../numeric.js';
import { isUndecidedRead } from '../../use-inference.js';
import { mathTakesElem } from '../math-args.js';
import { retargetPositionArms } from './args.js';

function isBareNumericLiteral(node: Expression): boolean {
  if (isParenthesizedExpression(node)) return isBareNumericLiteral(node.expression);
  if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken) {
    return isBareNumericLiteral(node.operand);
  }
  return isNumericLiteral(node) || isAbstractRead(node) || isUndecidedRead(node);
}

const FIXED_LITERAL_KINDS: Readonly<Record<string, Readonly<Record<number, ShaderType>>>> = {
  ldexp: { 1: i32T },
  extractBits: { 1: u32T, 2: u32T },
  insertBits: { 2: u32T, 3: u32T },
};

export function retargetIntrinsicLiterals(
  args: Expr[],
  node: CallExpression,
  intrinsicId: string,
): void {
  if (intrinsicId === 'length' || intrinsicId === 'distance' || intrinsicId === 'dot') return;
  const fixed = FIXED_LITERAL_KINDS[intrinsicId] ?? {};
  for (const [index, kind] of Object.entries(fixed)) {
    const i = Number(index);
    const argNode = node.arguments[i];
    if (argNode && args[i]) args[i] = retargetIntLitCtx(args[i]!, argNode, kind);
  }
  if (!mathTakesElem(intrinsicId, 'f32') && mathTakesElem(intrinsicId, 'i32')) {
    for (let i = 0; i < args.length; i++) {
      const argNode = node.arguments[i];
      if (fixed[i] === undefined && argNode && args[i]?.op === 'select') {
        args[i] = retargetPositionArms(args[i]!, argNode, i32T);
      }
    }
  }
  const typedIndex = node.arguments.findIndex(
    (a, i) => !isBareNumericLiteral(a) && !(args[i] !== undefined && isKindlessBitwise(args[i]!)),
  );
  const peerIndex =
    typedIndex >= 0 ? typedIndex : node.arguments.findIndex((a) => !isBareNumericLiteral(a));
  const toPeer = (e: Expr, n: Expression, t: ShaderType): Expr =>
    isKindlessBitwise(e) ? retargetIntLit(e, n, t) : retargetIntLitCtx(e, n, t);
  const peer = peerIndex >= 0 ? args[peerIndex]?.type : undefined;
  if (!peer && !mathTakesElem(intrinsicId, 'f32') && mathTakesElem(intrinsicId, 'i32')) {
    for (let i = 0; i < args.length; i++) {
      if (fixed[i] !== undefined) continue;
      const argNode = node.arguments[i];
      if (argNode && args[i] && isIntegerLiteralTree(argNode)) {
        args[i] = retargetIntLitCtx(args[i]!, argNode, i32T);
      }
    }
  }
  if (!peer) return;
  const target = literalPeerType(peer);
  if (peerIndex > 0 && target.kind === 'scalar' && mathTakesElem(intrinsicId, target.scalar)) {
    const argNode = node.arguments[0];
    if (argNode && args[0] && fixed[0] === undefined) {
      args[0] = toPeer(args[0], argNode, target);
    }
  }
  for (let i = 1; i < args.length; i++) {
    if (fixed[i] !== undefined) continue;
    const argNode = node.arguments[i];
    if (!argNode) continue;
    if (intrinsicId === 'mix' && i === 2 && isF64(target)) {
      args[i] = retargetIntLitCtx(args[i]!, argNode, f32T);
      continue;
    }
    args[i] = toPeer(args[i]!, argNode, target);
  }
}
