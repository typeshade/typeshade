import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, ForStatement, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isForStatement,
  isFunctionLike,
  isIdentifier,
  isPrefixUnaryExpression,
  isStatement,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { BinOp, Expr } from '../../../../core/ir/nodes.js';
import { boolT, f32T, f64T, i32T, isF64, isVec, isVec64, u32T } from '../../../../core/ir/types.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { abstractTreeOf } from '../../abstract-const.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isIntegerQuotient, isKindlessBitwise } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { retargetWrittenIntLit } from '../../retarget-written-int-lit.js';
import { selectArmNodes, stripParens } from '../../select-arms.js';
import { inferredOfExpr, inferredReadAt, readsUndecided } from '../../use-inference.js';
import { lowerCounterAs, readsCounter } from '../counter-reading.js';
import { lowerArithmeticOf } from './arithmetic.js';
import { binaryPartsOf } from './binary-parts.js';
import { arithOperator, compareOperator } from './operators.js';
import { lowerPower } from './power.js';

type Side = 'left' | 'right';

const foldsToInteger = (expr: Expr, node: Expression): boolean =>
  typeKey(expr.type) === 'f32' &&
  [i32T, u32T].some((t) => typeKey(retargetWrittenIntLit(expr, node, t).type) === typeKey(t));

export function mayBeInteger(expr: Expr, node: Expression): boolean {
  const inner = stripParens(node);
  if (foldsToInteger(expr, inner)) return true;
  const read = inferredOfExpr(expr) ?? inferredReadAt(inner);
  if (read !== undefined && (read.type === undefined || read.open === true)) return true;
  const written = abstractTreeOf(inner);
  if (written !== undefined) return written.integerWritten;
  if (isKindlessBitwise(expr) || isIntegerQuotient(expr)) return true;
  if (expr.op === 'matchExpr') return readsUndecided(expr);
  const arms = expr.op === 'select' ? selectArmNodes(expr, inner) : undefined;
  if (expr.op === 'select' && arms !== undefined) {
    return mayBeInteger(expr.ifTrue, arms.whenTrue) && mayBeInteger(expr.ifFalse, arms.whenFalse);
  }
  if (expr.op === 'unop' && isPrefixUnaryExpression(inner)) {
    return mayBeInteger(expr.a, inner.operand);
  }
  return (
    expr.op === 'binop' &&
    isBinaryExpression(inner) &&
    mayBeInteger(expr.a, inner.left) &&
    mayBeInteger(expr.b, inner.right)
  );
}

type FloatOperator = BinOp | '**' | 'compare';

function floatOperator(kind: SyntaxKind): FloatOperator | undefined {
  if (kind === SyntaxKind.AsteriskAsteriskToken) return '**';
  return arithOperator(kind) ?? (compareOperator(kind) === undefined ? undefined : 'compare');
}

export function floatBeside(operator: FloatOperator, peer: ShaderType): ShaderType | undefined {
  if (typeKey(peer) === 'f32') return f32T;
  if (isF64(peer)) return operator === '%' || operator === '**' ? undefined : f64T;
  if (operator === '**' || operator === 'compare') return undefined;
  if (isVec(peer)) return peer.elem === 'f32' ? f32T : undefined;
  if (isVec64(peer)) return operator === '%' ? undefined : f64T;
  return peer.kind === 'mat' && peer.elem === 'f32' && operator === '*' ? f32T : undefined;
}

function headerTested(node: Node): ForStatement | undefined {
  let child = node;
  while (!isStatement(child) && !isFunctionLike(child)) {
    const parent = child.parent;
    if (isForStatement(parent)) return parent.condition === child ? parent : undefined;
    child = parent;
  }
  return undefined;
}

function comparesOwnCounter(
  node: BinaryExpression,
  side: Expression,
  scope: LoweringScope,
): boolean {
  if (compareOperator(node.operatorToken.kind) === undefined) return false;
  const list = headerTested(node)?.initializer;
  if (list === undefined || !isVariableDeclarationList(list)) return false;
  const own = new Set(list.declarations.map((d) => (isIdentifier(d.name) ? d.name.text : '')));
  return readsCounter(side, scope)?.counters.some((c) => own.has(c.text)) === true;
}

export function counterSide(node: BinaryExpression, scope: LoweringScope): Side | undefined {
  if (floatOperator(node.operatorToken.kind) === undefined) return undefined;
  const left = readsCounter(node.left, scope) !== undefined;
  const right = readsCounter(node.right, scope) !== undefined;
  if (left === right) return undefined;
  const side = left ? 'left' : 'right';
  return comparesOwnCounter(node, node[side], scope) ? undefined : side;
}

export function lowerBesideFloat(
  node: BinaryExpression,
  side: Side,
  peer: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual: ShaderType | undefined,
): Expr | undefined | 'ordinary' {
  const kind = node.operatorToken.kind;
  const want = floatBeside(floatOperator(kind)!, peer.type);
  if (want === undefined) return 'ordinary';
  if (mayBeInteger(peer, side === 'left' ? node.right : node.left)) return 'ordinary';
  const counter = lowerCounterAs(node[side], want, sourceFile, scope, diagnostics);
  if (counter === undefined) return undefined;
  const [left, right] = side === 'left' ? [counter, peer] : [peer, counter];
  const arith = arithOperator(kind);
  if (arith !== undefined) {
    return lowerArithmeticOf(binaryPartsOf(node, sourceFile), arith, left, right, {
      sourceFile,
      scope,
      diagnostics,
      contextual,
      quotient: undefined,
    });
  }
  const cop = compareOperator(kind);
  return cop === undefined
    ? lowerPower(left, right, node, sourceFile, scope, diagnostics)
    : { op: 'compare', type: boolT, cop, a: left, b: right };
}
