// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isOptional, optionalInner, presentFlagOf, valueOf } from '../optional.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { defaultInScope } from './default-readers.js';
import { declaresParamDefault, requiredParamCount } from './param-defaults.js';
import { pushDiag } from './push-diag.js';

export interface ElasticShape {
  readonly omittable?: readonly boolean[];
  readonly rest?: ShaderType;
}

export const isElastic = (shape: ElasticShape | undefined): boolean =>
  shape !== undefined && (shape.rest !== undefined || shape.omittable?.some(Boolean) === true);

function hasEffect(x: ts.Node): boolean {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (
      ts.isCallExpression(n) ||
      ts.isNewExpression(n) ||
      ts.isAwaitExpression(n) ||
      ts.isDeleteExpression(n) ||
      (ts.isBinaryExpression(n) &&
        n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
      ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
        (n.operator === ts.SyntaxKind.PlusPlusToken ||
          n.operator === ts.SyntaxKind.MinusMinusToken))
    ) {
      found = true;
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(x);
  return found;
}

export function takenArguments(
  written: readonly ts.Expression[],
  takes: number,
  shape: ElasticShape | undefined,
): readonly ts.Expression[] {
  return isElastic(shape) && written.length > takes ? written.slice(0, takes) : written;
}

const isLiteral = (x: ts.Expression): boolean =>
  ts.isNumericLiteral(x) ||
  x.kind === ts.SyntaxKind.TrueKeyword ||
  x.kind === ts.SyntaxKind.FalseKeyword;

export function hoistedArguments(
  args: readonly ts.Expression[],
  takesLeast: number,
  want: (i: number) => ShaderType | undefined,
  shown: string,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): readonly Expr[] | undefined | null {
  const last = args.reduce((found, a, i) => (i >= takesLeast && hasEffect(a) ? i : found), -1);
  if (last < 0) return null;
  if (!scope.canHoist()) {
    pushDiag(
      diagnostics,
      sourceFile,
      args[last]!,
      `"${args[last]!.getText(sourceFile)}" has a call or a write in it, and "${shown}" does not take it, ` +
        `so it runs first and its value is dropped: that is not supported yet (change 0162) where this ` +
        `call stands, in a loop's test. Run it in a statement before the call.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const out: Expr[] = [];
  for (const [i, arg] of args.entries()) {
    const value = scope.lower.expression(arg, sourceFile, scope, diagnostics, want(i));
    if (value === undefined) return undefined;
    out.push(i <= last && !isLiteral(arg) ? scope.hoistTemp('_arg', value) : value);
  }
  return out;
}

export function optionalForDefault(
  arg: ts.Expression,
  decl: FuncDecl,
  index: number,
  scope: LoweringScope,
): ShaderType | undefined {
  const want = decl.params[index]?.type;
  if (want === undefined || isOptional(want) || !declaresParamDefault(decl, index)) {
    return undefined;
  }
  if (!ts.isIdentifier(arg)) return undefined;
  const held = scope.resolve(arg.text)?.type;
  const inner = optionalInner(held);
  return inner !== undefined && typeKey(inner) === typeKey(want) ? held : undefined;
}

export function valueOrDefault(
  value: Expr,
  want: ShaderType,
  decl: FuncDecl,
  index: number,
  scope: LoweringScope,
): Expr | undefined {
  const fallback = defaultInScope(decl, index, scope);
  if (fallback === undefined) return undefined;
  return {
    op: 'select',
    type: want,
    cond: presentFlagOf(value),
    ifTrue: valueOf(value, want),
    ifFalse: fallback,
  };
}

export function refuseShortRestCall(
  node: ts.CallExpression,
  decl: FuncDecl,
  leading: number,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const passed = node.arguments.length;
  const required = requiredParamCount(decl, leading);
  if (passed >= required) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `This call passes ${String(passed)} argument(s), and the value it calls may hold "${decl.name}", which ` +
      `needs ${String(required)}. A rest parameter fixes no count, and a shader has no undefined ` +
      `to fill the rest: pass every argument that a function held under the type needs.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return true;
}
