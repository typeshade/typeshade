// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { setOrigin } from './identity/origin.js';
import type { Expression, SourceFile } from 'typescript/ast';
import { isArrayLiteralExpression } from 'typescript/ast/is';
import { madeName } from '../../../core/ir/marked-names.js';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { u32T, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { settleUnionRead } from '../union/read.js';
import { holdsItself, type HeldCaptures } from './captured.js';
import { newCell } from './cells/registry.js';
import { functionValueSignature, type FunctionSignature } from './registry.js';
import { heldMemberCalls, heldSwitch, lowerFunctionValue, lowerHeldCall } from './value.js';

const HELD = madeName('callback_held');

function takesFewer(from: FunctionSignature, to: FunctionSignature): boolean {
  if (isElastic(from) || isElastic(to) || from.params.length >= to.params.length) return false;
  return (
    from.params.every((p, i) => typeKey(p) === typeKey(to.params[i]!)) &&
    (to.ret.kind === 'void' || typeKey(from.ret) === typeKey(to.ret))
  );
}

function wrapperDecl(
  name: string,
  node: Expression,
  from: ShaderType,
  to: FunctionSignature,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const taken = functionValueSignature(from)!.params.length;
  const params = [
    { name: HELD, type: from },
    ...to.params.map((type, i) => ({ name: madeName(`a${String(i)}`), type })),
  ];
  const held: Expr = { op: 'param', type: from, name: HELD };
  const args = params.slice(1, taken + 1).map((p): Expr => ({ op: 'param', ...p }));
  let body: Stmt[];
  if (to.ret.kind === 'void') {
    const calls = heldMemberCalls(node, held, sourceFile, scope, diagnostics, args);
    if (calls === undefined || calls.some(({ call }) => call.op !== 'call')) return undefined;
    body = [heldSwitch(held, calls)];
  } else {
    const result = lowerHeldCall(node, held, sourceFile, scope, diagnostics, args);
    if (result === undefined) return undefined;
    body = [{ s: 'return', expr: result }];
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
  if (from === undefined || to === undefined || !takesFewer(from, to)) return value;
  if (isArrayLiteralExpression(node.parent)) return value;
  const target = (contextual as { name: string }).name;
  const source = (value.type as { name: string }).name;
  let failed = false;
  const built = scope.buildFunction(
    `fewer|${source}|${target}`,
    'fewer_value',
    authorTypeText(contextual),
    [],
    (name) => {
      const decl = wrapperDecl(name, node, value.type, to, sourceFile, scope, diagnostics);
      failed = decl === undefined;
      return decl ?? { name, params: [], ret: to.ret, body: [] };
    },
  );
  if (built === undefined || failed) return undefined;
  setOrigin(built, { kind: 'held', from: source });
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
  return settled === undefined || contextual === undefined
    ? settled
    : widen(settled, node, contextual, sourceFile, scope, diagnostics);
}
