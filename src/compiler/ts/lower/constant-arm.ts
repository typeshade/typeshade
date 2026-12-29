// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { ConditionalExpression, Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { CmpOp, Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { unparenthesized } from '../function-values/made-function.js';
import { functionValueSignature, functionValueT } from '../function-values/registry.js';
import { keepsIds, parameterFlow, signatureFlow } from '../key-flow.js';
import { namedCallee } from './local-functions/named-callee.js';

type Compare = (a: number, b: number) => boolean;

const COMPARES: Readonly<Record<CmpOp, Compare>> = {
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
};

function literalCondition(cond: Expr): boolean | undefined {
  if (cond.op === 'lit') return typeof cond.value === 'boolean' ? cond.value : undefined;
  if (cond.op !== 'compare' || cond.a.op !== 'lit' || cond.b.op !== 'lit') return undefined;
  const [a, b] = [cond.a.value, cond.b.value];
  if (typeof a !== 'number' || typeof b !== 'number') return undefined;
  return COMPARES[cond.cop](a, b);
}

function namedType(
  arm: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  const at = unparenthesized(arm);
  const decl = isIdentifier(at) ? namedCallee(at, scope) : undefined;
  if (decl === undefined || !scope.calleeReady(decl, at, sourceFile, [])) return undefined;
  const params = decl.params.slice(scope.capturesOf(decl.name).length).map((p) => p.type);
  return functionValueT({ params, ret: decl.ret });
}

export function onlyFunctionArm(
  node: ConditionalExpression,
  cond: Expr | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expression | undefined {
  const holds = cond && literalCondition(cond);
  if (holds === undefined) return undefined;
  const [a, b] = [node.whenTrue, node.whenFalse].map((arm) => namedType(arm, sourceFile, scope));
  const [mine, theirs] = [functionValueSignature(a), functionValueSignature(b)];
  if (mine === undefined || theirs === undefined) return undefined;
  if (keepsIds(signatureFlow(mine, theirs)) || keepsIds(signatureFlow(theirs, mine))) {
    return undefined;
  }
  if ([parameterFlow(mine, theirs), parameterFlow(theirs, mine)].every((f) => f === 'none')) {
    return undefined;
  }
  return holds ? node.whenTrue : node.whenFalse;
}
