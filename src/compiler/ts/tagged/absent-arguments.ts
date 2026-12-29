import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isIdentifier,
  isPrefixUnaryExpression,
  isSpreadElement,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { declarationOf } from '../lower/closures.js';
import { defaultInScope } from '../lower/default-readers.js';
import { isLiteralNode } from '../lower/hoist-order.js';
import { defaultNodeOf } from '../lower/param-defaults.js';
import { skipParens } from '../narrowing/paths.js';
import {
  isOptional,
  logicalTypeKey as typeKey,
  mayBeOptional,
  optionalInner,
  optionalT,
  presentFlagOf,
  valueOf,
} from '../optional.js';

function sameDefault(
  a: Expression | 'absent' | undefined,
  b: Expression | 'absent' | undefined,
): boolean {
  if (typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (a === b) return true;
  if (a.getText() !== b.getText()) return false;
  const named = (node: Node): (Node | undefined)[] =>
    isIdentifier(node)
      ? [declarationOf(node)]
      : node.getChildren().flatMap((child) => named(child));
  const inB = named(b);
  return named(a).every((decl, i) => decl === inB[i]);
}

export const anotherDefault = (target: FuncDecl, decl: FuncDecl, i: number): boolean =>
  !sameDefault(defaultNodeOf(target, i), defaultNodeOf(decl, i));

const NEVER_ABSENT: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
  SyntaxKind.AsteriskAsteriskToken,
]);

const BUILT: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.ObjectLiteralExpression,
  SyntaxKind.ArrayLiteralExpression,
  SyntaxKind.NewExpression,
  SyntaxKind.ThisKeyword,
]);

function isAlwaysThere(argument: Expression, scope: LoweringScope): boolean {
  const x = skipParens(argument);
  if (isLiteralNode(x) || isPrefixUnaryExpression(x) || BUILT.has(x.kind)) return true;
  if (isBinaryExpression(x)) return NEVER_ABSENT.has(x.operatorToken.kind);
  if (!isIdentifier(x)) return false;
  const held = scope.resolve(x.text)?.type;
  return held !== undefined && held.kind !== 'void' && !isOptional(held);
}

export const otherAbsence = (target: FuncDecl, decl: FuncDecl, i: number): boolean =>
  target.params[i] !== undefined &&
  isOptional(target.params[i]!.type) !== isOptional(decl.params[i]!.type);

export function mayLeaveOut(
  node: Node,
  given: number,
  i: number,
  mode: string | undefined,
  scope: LoweringScope,
): boolean {
  if (i > given) return true;
  if (mode === 'inout') return false;
  const written = isCallExpression(node) ? node.arguments : undefined;
  const argument = written?.some(isSpreadElement) === true ? undefined : written?.[i - 1];
  return argument === undefined || !isAlwaysThere(argument, scope);
}

export const canTakeAbsent = ({ type, mode }: FuncDecl['params'][number]): boolean =>
  mode !== 'inout' && (isOptional(type) || mayBeOptional(type));

export const takingAbsent = (p: FuncDecl['params'][number]): FuncDecl['params'][number] =>
  isOptional(p.type) ? p : { ...p, type: optionalT(p.type) };

export function givenOrDefault(
  target: FuncDecl,
  i: number,
  given: FuncDecl['params'][number],
  scope: LoweringScope,
): Expr | undefined {
  const argument: Expr = { op: 'param', name: given.name, type: given.type };
  const { name, type: want } = target.params[i]!;
  if (typeKey(want) === typeKey(given.type)) return argument;
  const inner = optionalInner(given.type);
  if (inner === undefined || typeKey(want) !== typeKey(inner)) return undefined;
  const params = [{ name: 'given', type: given.type }];
  const left = defaultInScope(target, i, scope, params);
  if (left === undefined) return undefined;
  const value: Expr = { op: 'param', ...params[0]! };
  const filled = scope.buildFunction(
    `given-or-default:${target.name}:${i}`,
    `${target.name}_given_${name}`,
    `${target.name}.${name}`,
    [],
    (built) => ({
      name: built,
      params,
      ret: want,
      body: [
        {
          s: 'if',
          arms: [
            { cond: presentFlagOf(value), body: [{ s: 'return', expr: valueOf(value, inner) }] },
          ],
        },
        { s: 'return', expr: left },
      ],
    }),
  );
  return filled && { op: 'call', type: want, fn: filled.name, args: [argument], declRef: filled };
}
