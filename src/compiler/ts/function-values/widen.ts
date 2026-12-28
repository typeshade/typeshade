// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import { isArrayLiteralExpression, isIdentifier } from 'typescript/ast/is';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { settleUnionRead } from '../union/read.js';
import { holdsItself, type HeldCaptures } from './captured.js';
import { adaptedArguments, adaptedResult, adapts, MADE } from './adapts.js';
import { declaredOmittable } from './declared-omittable.js';
import { refusedForNow } from './refused-for-now.js';
import { newCell } from './cells/registry.js';
import { functionValueSignature, type FunctionSignature } from './registry.js';
import { heldMemberCalls, heldSwitch, lowerFunctionValue, lowerHeldCall } from './value.js';
import { wantedFunctionType } from './wanted.js';

const HELD = 'callback_held';

function wrapperDecl(
  name: string,
  node: Expression,
  from: ShaderType,
  to: FunctionSignature,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const taken = functionValueSignature(from)!;
  const params = [
    { name: HELD, type: from },
    ...to.params.map((type, i) => ({ name: `a${String(i)}`, type })),
  ];
  const held: Expr = { op: 'param', type: from, name: HELD };
  const given = params.slice(1).map((p): Expr => ({ op: 'param', ...p }));
  const args = adaptedArguments(taken, given, (n) => scope.structByName(n));
  let body: Stmt[];
  if (to.ret.kind === 'void') {
    const calls = heldMemberCalls(node, held, sourceFile, scope, diagnostics, args);
    if (calls === undefined || calls.some(({ call }) => call.op !== 'call')) return undefined;
    body = [heldSwitch(held, calls)];
  } else {
    const result = lowerHeldCall(node, held, sourceFile, scope, diagnostics, args);
    if (result === undefined) return undefined;
    body = [{ s: 'return', expr: adaptedResult(result, to.ret) }];
  }
  return { name, params, ret: to.ret, body };
}

function keptValue(
  value: Expr,
  target: string,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): HeldCaptures {
  if (!holdsItself([value], target, sourceFile, (n) => scope.structByName(n))) {
    return { values: [value], slots: [{ type: value.type }] };
  }
  return {
    values: [newCell(value.type, value, node)],
    slots: [{ type: u32T, cell: value.type }],
  };
}

function namedByAuthor(
  said: readonly TsCompilerDiagnostic[],
  node: Expression,
  from: ShaderType,
  to: ShaderType,
  sourceFile: SourceFile,
): readonly TsCompilerDiagnostic[] {
  const message =
    `A value of type ${authorTypeText(from)} as ${authorTypeText(to)} is not supported yet: ` +
    `write an arrow function of the wanted type that calls it.`;
  return said.map((d) =>
    d.message.includes(MADE) ? makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED) : d,
  );
}

function widen(
  value: Expr,
  node: Expression,
  contextual: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const from = functionValueSignature(value.type);
  const to = functionValueSignature(contextual);
  if (from === undefined || to === undefined) return value;
  if (typeKey(value.type) === typeKey(contextual)) return value;
  if (!adapts(from, to, declaredOmittable(node, sourceFile, scope))) return value;
  const named = isIdentifier(node) && scope.resolve(node.text) === undefined;
  if (isArrayLiteralExpression(node.parent) && !named) return value;
  const target = (contextual as { name: string }).name;
  const source = (value.type as { name: string }).name;
  let failed = false;
  const built = scope.buildFunction(
    `fewer|${source}|${target}`,
    MADE,
    authorTypeText(contextual),
    [],
    (name) => {
      const said: TsCompilerDiagnostic[] = [];
      const decl = wrapperDecl(name, node, value.type, to, sourceFile, scope, said);
      diagnostics.push(...namedByAuthor(said, node, value.type, contextual, sourceFile));
      failed = decl === undefined;
      return decl ?? { name, params: [], ret: to.ret, body: [] };
    },
  );
  if (built === undefined || failed) return undefined;
  return lowerFunctionValue(
    built,
    node,
    sourceFile,
    scope,
    diagnostics,
    contextual,
    authorTypeText(contextual),
    keptValue(value, target, node, sourceFile, scope),
  );
}

export function settleRead(
  value: Expr | undefined,
  node: Expression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const settled = settleUnionRead(value, node, contextual, sourceFile, scope, diagnostics);
  if (settled === undefined || contextual === undefined) return settled;
  const leftOut = declaredOmittable(node, sourceFile, scope);
  return refusedForNow(settled, node, contextual, leftOut, sourceFile, diagnostics)
    ? undefined
    : widen(settled, node, wantedFunctionType(contextual)!, sourceFile, scope, diagnostics);
}
