// Implements: Rule 7.9, Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { CallExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, voidT, type ShaderType } from '../../../core/ir/types.js';
import { eachExpr } from '../../../core/ir/visit.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { emittedCallee } from '../emitted-callee.js';
import { retargetIntLitCtx } from '../lit-coerce.js';
import { lowerIntoPlace } from '../lower/counter-reading.js';
import { isOptional, knownPresence, logicalTypeKey, optionalInner } from '../optional.js';
import { picksAValue } from '../lower/optional-arguments.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { readsOnce } from '../lower/optional-values/operands.js';
import { lowerReferenceArgument } from '../lower/references.js';
import { runningFirst } from '../sequence/moved.js';
import { argumentsRunFirst } from '../sequence/runs-once.js';
import { asPassedPlace } from './copied-places.js';
import { holdsRefusedCall } from './held-call-members.js';
import { functionValueSignature } from './registry.js';
import { functionValueMembers, nameHelper, ownTypesOf, slotLayoutOf } from './state.js';
import { takesTheIds } from './values-ahead.js';

const HELD = 'held';

export type HeldBody = (
  held: Expr,
  args: readonly Expr[],
  diagnostics: TsCompilerDiagnostic[],
) => readonly Stmt[] | undefined;

function readOnlyOnce(held: Expr, sourceFile: SourceFile): boolean {
  const { name } = held.type as { name: string };
  const members = functionValueMembers(sourceFile, name);
  const { of } = slotLayoutOf(sourceFile, name);
  if (members.length > 1) return members.every((m) => (of.get(m) ?? []).length === 0);
  const captured = members.length === 0 ? 0 : (of.get(members[0]!) ?? []).length;
  return captured === 1 && !isElastic(functionValueSignature(held.type));
}

const runsAgain = (held: Expr, sourceFile: SourceFile, scope: LoweringScope): boolean =>
  !readsOnce(held) && scope.runsCode(held) && !readOnlyOnce(held, sourceFile);

export function takenOnce(
  node: Expression,
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr {
  return scope.canHoist() && runsAgain(held, sourceFile, scope)
    ? scope.hoistTemp('_callee', held, node)
    : held;
}

export function takeTheIdsOf(held: Expr, sourceFile: SourceFile): boolean {
  const signature = functionValueSignature(held.type)!;
  const { name } = held.type as { name: string };
  return functionValueMembers(sourceFile, name).every((member) =>
    takesTheIds(signature, ownTypesOf(sourceFile, member)),
  );
}

export function afterCallee(call: Expr, held: Expr, scope: LoweringScope): Expr {
  const moved: Expr[] = [];
  eachExpr(held, (e) => {
    if (e.op === 'varref' && scope.runsCode(e)) moved.push(e);
  });
  return runningFirst(call, moved);
}

export interface HeldArguments {
  readonly args: Expr[];
  readonly params: FuncDecl['params'];
}

type Construct = Extract<Expr, { op: 'construct' }>;

export interface RefusedArgument {
  readonly refused: Expression;
}

export const isRefused = (passed: HeldArguments | RefusedArgument): passed is RefusedArgument =>
  'refused' in passed;

export const isRefusedForAll = (passed: HeldArguments | RefusedArgument): boolean =>
  isRefused(passed) && holdsRefusedCall(passed.refused);

function withoutKnownPresence(value: Expr): Expr {
  if (value.op === 'select' && isOptional(value.type)) {
    const [ifTrue, ifFalse] = [value.ifTrue, value.ifFalse].map(withoutKnownPresence);
    const areBoth = !isOptional(ifTrue!.type) && !isOptional(ifFalse!.type);
    return areBoth ? { ...value, type: ifTrue!.type, ifTrue: ifTrue!, ifFalse: ifFalse! } : value;
  }
  return knownPresence(value) === true ? (value as Construct).args[0]! : value;
}

function lowerForOptional(
  written: Expression,
  type: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const inner = optionalInner(type);
  const said: TsCompilerDiagnostic[] = [];
  if (inner !== undefined) {
    const attempt = (
      want: ShaderType,
      into: TsCompilerDiagnostic[],
      takes: (own: ShaderType) => boolean,
    ): Expr | undefined => {
      const keeps = (value: Expr | undefined): value is Expr =>
        into.length === 0 && value !== undefined && takes(value.type);
      const lowered = (): Expr | undefined => {
        const value = lowerIntoPlace(written, want, sourceFile, scope, into);
        return value && withoutKnownPresence(value);
      };
      const value = scope.keepingIf(lowered, keeps);
      return keeps(value) ? value : undefined;
    };
    const isInner = (own: ShaderType): boolean => logicalTypeKey(own) === logicalTypeKey(inner);
    const isEither = (own: ShaderType): boolean => isOptional(own) || isInner(own);
    const mayPick = picksAValue(written);
    const value =
      attempt(type!, said, mayPick ? isInner : isEither) ??
      (holdsRefusedCall(written) ? undefined : attempt(inner, [], isInner)) ??
      (mayPick && said.length === 0 ? attempt(type!, said, isEither) : undefined);
    if (value !== undefined) return value;
  }
  if (said.length === 0) return lowerIntoPlace(written, type, sourceFile, scope, diagnostics);
  diagnostics.push(...said);
  return undefined;
}

export function argumentsFor(
  node: CallExpression,
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): HeldArguments | RefusedArgument {
  const signature = functionValueSignature(held.type)!;
  const { name } = held.type as { name: string };
  const { of } = slotLayoutOf(sourceFile, name);
  const members = functionValueMembers(sourceFile, name).map((member) => ({
    name: member,
    decl: emittedCallee(scope, member),
    leading: (of.get(member) ?? []).length,
  }));
  const args: Expr[] = [];
  const params: FuncDecl['params'][number][] = [];
  for (const [i, written] of node.arguments.entries()) {
    const type: ShaderType | undefined = signature.params[i] ?? signature.rest;
    const writer = members.find(({ decl, leading }) => decl?.params[leading + i]?.mode === 'inout');
    const by = writer?.decl!.params[writer.leading + i];
    const lowered =
      by === undefined
        ? lowerForOptional(written, type, sourceFile, scope, diagnostics)
        : lowerReferenceArgument(written, by, writer!.name, sourceFile, scope, diagnostics);
    if (lowered === undefined) return { refused: written };
    const arg = type === undefined ? lowered : retargetIntLitCtx(lowered, written, type);
    args.push(arg);
    const param = { name: `a${String(i)}`, type: arg.type };
    params.push(by === undefined ? param : { ...param, mode: 'inout' });
  }
  return { args, params };
}

export function calledThroughHelper(
  node: CallExpression,
  held: Expr,
  body: HeldBody,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly call: Expr | undefined } | undefined {
  if (scope.canHoist()) return undefined;
  const { name } = held.type as { name: string };
  const members = functionValueMembers(sourceFile, name);
  if (members.length === 0) return undefined;
  const again = runsAgain(held, sourceFile, scope);
  if (!again && (members.length === 1 || !takeTheIdsOf(held, sourceFile))) return undefined;
  const found: TsCompilerDiagnostic[] = [];
  const { value: passed, drop } = scope.tentatively(() =>
    argumentsFor(node, held, sourceFile, scope, found),
  );
  const runsFirst = isRefused(passed)
    ? isRefusedForAll(passed)
    : argumentsRunFirst(passed.args, scope);
  if (!again && !runsFirst) {
    drop();
    return undefined;
  }
  diagnostics.push(...found);
  if (isRefused(passed)) return { call: undefined };
  return throughHelper(held, passed, body, sourceFile, scope, diagnostics);
}

export function throughHelper(
  held: Expr,
  passed: HeldArguments,
  body: HeldBody,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly call: Expr | undefined } {
  const { name } = held.type as { name: string };
  const members = functionValueMembers(sourceFile, name);
  const params: FuncDecl['params'] = [{ name: HELD, type: held.type }, ...passed.params];
  const [value, ...rest] = params.map((p) => {
    const read: Expr = { op: 'param', type: p.type, name: p.name };
    return p.mode === 'inout' ? asPassedPlace(read) : read;
  });
  const statements = body(value!, rest, diagnostics);
  if (statements === undefined) return { call: undefined };
  const last = statements.at(-1);
  const ret = last?.s === 'return' && last.expr !== undefined ? last.expr.type : voidT;
  const shape = passed.params.map((p) => `${p.mode ?? ''}${typeKey(p.type)}`);
  const built = scope.buildFunction(
    `called|${name}|${members.join()}|${shape.join()}|${typeKey(ret)}`,
    'call_held',
    authorTypeText(held.type),
    [],
    (helper) => ({ name: helper, params, ret, body: statements }),
  );
  if (built === undefined) return { call: undefined };
  nameHelper(sourceFile, built.name, authorTypeText(held.type));
  const args = [held, ...passed.args];
  return { call: { op: 'call', type: built.ret, fn: built.name, args, declRef: built } };
}
