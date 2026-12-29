// Implements: Rule 8.17, Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isConditionalExpression,
  isFunctionLike,
  isIdentifier,
  isPropertyAccessExpression,
  isReturnStatement,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { keyFlow } from '../key-flow.js';
import { keysOf, keyTypeT } from '../key-types.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { peek } from '../lower/peek.js';
import {
  logicalTypeKey as typeKey,
  optionalAbsence,
  optionalInner,
  optionalT,
  type Absence,
} from '../optional.js';
import { unparenthesized } from './made-function.js';
import { functionValueSignature, functionValueT, isFunctionValue } from './registry.js';
import { settleRead } from './widen.js';

function keysOfBoth(a: ShaderType, b: ShaderType, either: boolean): ShaderType | undefined {
  const [mine, theirs] = [keysOf(a), keysOf(b)];
  if (mine === undefined || theirs === undefined) return undefined;
  const keys = either ? [...mine, ...theirs] : mine.filter((k) => theirs.includes(k));
  return keys.length === 0 ? undefined : keyTypeT(keys);
}

function common(
  a: ShaderType,
  b: ShaderType,
  absence: (a: number, b: number) => number,
  first: (a: ShaderType, b: ShaderType) => boolean,
): ShaderType | undefined {
  const [mine, theirs] = [optionalInner(a) ?? a, optionalInner(b) ?? b];
  if (typeKey(mine) !== typeKey(theirs)) return undefined;
  const inner = first(mine, theirs)
    ? mine
    : first(theirs, mine)
      ? theirs
      : keysOfBoth(mine, theirs, absence(1, 0) === 1);
  const mask = absence(optionalAbsence(a) ?? 0, optionalAbsence(b) ?? 0);
  return inner === undefined || mask === 0 ? inner : optionalT(inner, mask as Absence);
}

const holds = (a: ShaderType, b: ShaderType): boolean => keyFlow(b, a) !== 'none';

export function commonFunctionType(a: ShaderType, b: ShaderType): ShaderType | undefined {
  const [mine, theirs] = [functionValueSignature(a), functionValueSignature(b)];
  if (mine === undefined || theirs === undefined || typeKey(a) === typeKey(b)) return undefined;
  if (isElastic(mine) || isElastic(theirs) || mine.params.length !== theirs.params.length) {
    return undefined;
  }
  const params = mine.params.map((p, i) =>
    common(
      p,
      theirs.params[i]!,
      (x, y) => x & y,
      (x, y) => holds(y, x),
    ),
  );
  const ret = common(mine.ret, theirs.ret, (x, y) => x | y, holds);
  if (ret === undefined || !params.every((p) => p !== undefined)) return undefined;
  return functionValueT({ params, ret });
}

export const commonFunctionTypeOf = (types: readonly ShaderType[]): ShaderType | undefined =>
  types.every(isFunctionValue)
    ? types.reduce<ShaderType | undefined>(
        (a, b) => (a === undefined || typeKey(a) === typeKey(b) ? a : commonFunctionType(a, b)),
        types[0],
      )
    : undefined;

function settledIn(
  type: ShaderType,
  value: Expr,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const x = unparenthesized(node);
  return isIdentifier(x) || isPropertyAccessExpression(x)
    ? scope.lower.expression(x, sourceFile, scope, diagnostics, type)
    : settleRead(value, node, type, sourceFile, scope, diagnostics);
}

export function asCommonType(
  arms: readonly [Expr | undefined, Expr | undefined],
  nodes: readonly [Expression, Expression],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): readonly [Expr | undefined, Expr | undefined] {
  const [a, b] = arms;
  if (a === undefined || b === undefined) return arms;
  const type = commonFunctionType(a.type, b.type);
  if (type === undefined) return arms;
  const settled = (value: Expr, node: Expression): Expr | undefined =>
    settledIn(type, value, node, sourceFile, scope, diagnostics);
  return [settled(a, nodes[0]), settled(b, nodes[1])];
}

export function refusesChoice(
  callee: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const choice = unparenthesized(callee);
  if (!isConditionalExpression(choice)) return false;
  const read = (x: Expression, into: TsCompilerDiagnostic[]): Expr | undefined =>
    scope.withoutTrace(() => scope.lower.expression(x, sourceFile, scope, into));
  const arms = [choice.whenTrue, choice.whenFalse];
  if (!arms.every((arm) => isFunctionValue(read(arm, [])?.type))) return false;
  const said: TsCompilerDiagnostic[] = [];
  read(choice, said);
  diagnostics.push(...said);
  return said.length > 0;
}

export function asReturnedType(
  first: Expr | undefined,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const owner = scope.ownerNode();
  if (scope.inferredReturn() === undefined || owner === undefined) return first;
  if (first === undefined || !isFunctionValue(first.type)) return first;
  const returned: Expression[] = [];
  const visit = (n: Node): void => {
    if (isFunctionLike(n)) return;
    if (isReturnStatement(n) && n.expression !== undefined && n.expression !== node)
      returned.push(n.expression);
    n.forEachChild(visit);
  };
  owner.forEachChild(visit);
  const types = [first.type];
  for (const e of returned) {
    const type = peek(e, sourceFile, scope)?.type;
    if (type === undefined || !isFunctionValue(type)) return first;
    types.push(type);
  }
  const type = commonFunctionTypeOf(types);
  return type === undefined || typeKey(type) === typeKey(first.type)
    ? first
    : settledIn(type, first, node, sourceFile, scope, diagnostics);
}
