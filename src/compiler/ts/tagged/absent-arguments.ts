import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isIdentifier,
  isPrefixUnaryExpression,
  isSpreadElement,
} from 'typescript/ast/is';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { boolT, type ShaderType } from '../../../core/ir/types.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { shownParamName } from '../lower/function-signature/pattern-parameter.js';
import { authoredParamName } from '../lower/authored-param-name.js';
import { declarationOf } from '../lower/closures.js';
import { defaultInScope } from '../lower/default-readers.js';
import { isLiteralNode } from '../lower/hoist-order.js';
import { mayBeAbsent, mayBeUndefined } from '../lower/optional-arguments.js';
import { defaultNodeOf } from '../lower/param-defaults.js';
import { skipParens } from '../narrowing/paths.js';
import {
  absentOf,
  isOptional,
  logicalTypeKey as typeKey,
  mayBeOptional,
  optionalAbsence,
  optionalInner,
  optionalT,
  presentOf,
  valueOf,
} from '../optional.js';
import {
  defaultReplacesUndefined,
  isHeld,
  takesNull,
  takesUndefined,
} from '../lower/undefined-argument.js';
import { absentUnion } from '../union/coerce.js';
import { absentTagOf, isUnion } from '../union/registry.js';

export const ANOTHER_DEFAULT = 'gives an argument another default';

export const takesAnother = (p: FuncDecl['params'][number]): string =>
  `takes ${authorTypeText(p.type)} as "${shownParamName(p)}"`;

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

const holdsAValue = (type: ShaderType | undefined): boolean =>
  type !== undefined &&
  type.kind !== 'void' &&
  !isOptional(type) &&
  absentTagOf(type, 'undefined') === undefined;

function isAlwaysThere(argument: Expression, scope: LoweringScope): boolean {
  const x = skipParens(argument);
  if (isLiteralNode(x) || isPrefixUnaryExpression(x) || BUILT.has(x.kind)) return true;
  if (isBinaryExpression(x))
    return x.operatorToken.kind === SyntaxKind.QuestionQuestionToken
      ? isAlwaysThere(x.right, scope)
      : NEVER_ABSENT.has(x.operatorToken.kind);
  if (isConditionalExpression(x))
    return isAlwaysThere(x.whenTrue, scope) && isAlwaysThere(x.whenFalse, scope);
  if (isCallExpression(x) && isIdentifier(x.expression))
    return holdsAValue(scope.resolveCallee(x.expression.text)?.ret);
  if (!isIdentifier(x)) return false;
  const type = scope.resolve(x.text)?.type;
  if (type !== undefined && isUnion(type)) return !mayBeUndefined(x, x.getSourceFile(), scope);
  return holdsAValue(type);
}

const otherAbsence = (target: FuncDecl, decl: FuncDecl, i: number): boolean =>
  target.params[i] !== undefined &&
  isOptional(target.params[i]!.type) !== isOptional(decl.params[i]!.type);

function mayLeaveOut(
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

export function argumentsLeftOut(
  decl: FuncDecl,
  targets: readonly FuncDecl[],
  node: Node,
  given: number,
  scope: LoweringScope,
): number[] {
  const out: number[] = [];
  for (const [i, { mode }] of decl.params.entries()) {
    if (i === 0) continue;
    const differs = targets.some((t) => anotherDefault(t, decl, i));
    const fillsAfterAnother = out.length > 0 && defaultNodeOf(decl, i) !== undefined;
    if (!differs && !fillsAfterAnother) continue;
    const isTaken = differs && targets.some((t) => otherAbsence(t, decl, i));
    if (isTaken || mayLeaveOut(node, given, i, mode, scope)) out.push(i);
  }
  return out;
}

export const canTakeAbsent = ({ type, mode }: FuncDecl['params'][number]): boolean =>
  mode !== 'inout' && (isOptional(type) || mayBeOptional(type));

export function takingAbsent(p: FuncDecl['params'][number]): FuncDecl['params'][number] {
  const inner = optionalInner(p.type);
  if (inner === undefined) return { ...p, type: optionalT(p.type) };
  return optionalAbsence(p.type) === 2 ? { ...p, type: optionalT(inner, 3) } : p;
}

function mayPass(
  kind: 'undefined' | 'null',
  node: Node,
  i: number,
  scope: LoweringScope,
  sourceFile: SourceFile,
): boolean {
  const written = isCallExpression(node) ? node.arguments : undefined;
  if (written?.some(isSpreadElement) === true) return true;
  const argument = written?.[i - 1];
  return argument !== undefined && mayBeAbsent(argument, sourceFile, scope, kind);
}

export function givenOrDefault(
  target: FuncDecl,
  i: number,
  given: FuncDecl['params'][number],
  node: Node,
  scope: LoweringScope,
  sourceFile: SourceFile,
  needs: ((i: number) => void) | undefined,
): Expr | { readonly unlike: string } {
  const argument: Expr = { op: 'param', name: given.name, type: given.type };
  const { type: want } = target.params[i]!;
  const name = authoredParamName(target.params[i]!);
  const isSame = typeKey(want) === typeKey(given.type);
  if (isSame && !defaultReplacesUndefined(target, i)) return argument;
  const inner = optionalInner(given.type);
  const passesNull = takesNull(given.type) || (inner !== undefined && takesNull(inner));
  if (passesNull && !takesNull(want) && mayPass('null', node, i, scope, sourceFile))
    return { unlike: takesAnother(target.params[i]!) };
  const params = [{ name: 'given', type: given.type }];
  const left = defaultInScope(target, i, scope, params);
  const keeps = isOptional(want) || takesUndefined(want);
  if (inner === undefined || (left === undefined && needs === undefined && !keeps))
    return { unlike: ANOTHER_DEFAULT };
  const held: Expr = { op: 'param', ...params[0]! };
  const value = left === undefined && !keeps ? argument : held;
  const upcast = readonlyClassUpcast(
    valueOf(value, inner),
    optionalInner(want) ?? want,
    node,
    scope,
    sourceFile,
    'any',
  );
  const there = isOptional(want) ? presentOf(want, upcast) : upcast;
  if (typeKey(upcast.type) !== typeKey(optionalInner(want) ?? want))
    return { unlike: takesAnother(target.params[i]!) };
  if (left === undefined && !keeps) {
    needs!(i);
    return there;
  }
  const absent = absentValues(want, scope);
  const isNullOnly = needs !== undefined && !mayPass('undefined', node, i, scope, sourceFile);
  const fallback = left ?? absent.undefined ?? (isNullOnly ? absent.null : undefined);
  if (fallback === undefined) return { unlike: ANOTHER_DEFAULT };
  const arms: { cond: Expr; body: Stmt[] }[] = [
    { cond: isHeld(inner, held), body: [{ s: 'return', expr: there }] },
  ];
  if (optionalAbsence(given.type) === 3 && absent.null !== undefined)
    arms.push({
      cond: { op: 'member', type: boolT, base: held, field: 'isNull' },
      body: [{ s: 'return', expr: absent.null }],
    });
  const filled = scope.buildFunction(
    `given-or-default:${target.name}:${i}:${typeKey(given.type)}`,
    `${target.name}_given_${name}`,
    `${target.name}.${name}`,
    [],
    (built) => ({
      name: built,
      params,
      ret: want,
      body: [
        { s: 'if', arms },
        { s: 'return', expr: fallback },
      ],
    }),
  );
  return filled === undefined
    ? { unlike: ANOTHER_DEFAULT }
    : { op: 'call', type: want, fn: filled.name, args: [argument], declRef: filled };
}

function absentValues(
  want: ShaderType,
  scope: LoweringScope,
): { readonly undefined?: Expr | undefined; readonly null?: Expr | undefined } {
  const structs = (n: string) => scope.structByName(n);
  const inner = optionalInner(want);
  if (inner === undefined)
    return {
      undefined: absentUnion(want, 'undefined', structs),
      null: absentUnion(want, 'null', structs),
    };
  const absence = optionalAbsence(want)!;
  return {
    undefined: absence & 1 ? absentOf(want, inner, structs, 1) : undefined,
    null: absence & 2 ? absentOf(want, inner, structs, 2) : undefined,
  };
}
