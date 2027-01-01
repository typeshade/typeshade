import { isCallExpression } from 'typescript/ast/is';
import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { structT, u32T, type ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { emittedMemberName } from '../class-names/member-names.js';
import { classOfStruct, type LoweringScope } from '../context.js';
import { pushDiag } from '../lower/class-methods/push-diag.js';
import { refuseAbsentAt, shareParamDefaults, takeAbsentAt } from '../lower/param-defaults.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { declaredMember } from '../structs/contract-members.js';
import type { ContractMethod } from '../struct-model.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { zeroExprOf } from '../lower/class-methods/construct.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import {
  ANOTHER_DEFAULT,
  anotherDefault,
  argumentsLeftOut,
  canTakeAbsent,
  takingAbsent,
} from './absent-arguments.js';
import { caseFor, type Target } from './dispatch-case.js';
import { hierarchyOf, TAG_FIELD } from './hierarchy.js';
import { fieldGetter, fieldSetter } from './field-getter.js';
import { mayHold, memberPicked } from './lost-classes.js';
import { isTaggedBase } from './state.js';

export type Role = 'method' | 'get' | 'set';

function declaredIn(
  base: string,
  member: string,
  role: Role,
  scope: LoweringScope,
): ContractMethod | undefined {
  const byName = new Map(scope.classOrigins().map((s) => [s.decl.name, s]));
  return declaredMember(base, member, role === 'method' ? undefined : role, byName);
}

const withKeysOf = (type: ShaderType, declared: ShaderType | undefined): ShaderType =>
  declared !== undefined && typeKey(declared) === typeKey(type) ? declared : type;

function resultOf(
  base: string,
  declared: ContractMethod | undefined,
  decl: FuncDecl,
  scope: LoweringScope,
): ShaderType {
  const isContract = scope.classOrigins().find((s) => s.decl.name === base)?.contract !== undefined;
  const ret = declared?.ret;
  return isContract && ret?.kind === 'struct' ? ret : withKeysOf(decl.ret, ret);
}

export function dispatchDecl(
  base: string,
  member: string,
  decl: FuncDecl,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  role: Role = 'method',
  given: number = isCallExpression(node) ? node.arguments.length : decl.params.length,
): FuncDecl | undefined {
  memberPicked(base, member, role, sourceFile, scope);
  const contract = scope.classOrigins().find((s) => s.decl.name === base)?.contract !== undefined;
  const targets: Target[] = hierarchyOf(base, scope.classOrigins()).flatMap((cls, tag) => {
    const found = memberFunctionOf(cls, member, role, scope);
    if (found !== undefined) return [{ cls, tag, decl: found.decl }];
    const viaField = !contract
      ? undefined
      : role === 'get'
        ? fieldGetter(cls, member, scope)
        : role === 'set'
          ? fieldSetter(cls, member, scope)
          : undefined;
    return viaField === undefined ? [] : [{ cls, tag, decl: viaField }];
  });
  if (targets.length === 0) return undefined;
  const self = structT(base);
  if (
    !contract &&
    typeKey(decl.params[0]!.type) === typeKey(self) &&
    targets.every((t) => t.decl.name === decl.name)
  )
    return undefined;
  for (const t of targets)
    if (!scope.calleeReady(t.decl, node, sourceFile, diagnostics)) return undefined;
  const inout = decl.params[0]?.mode === 'inout';
  const leftOut = argumentsLeftOut(
    decl,
    targets.map((t) => t.decl),
    node,
    given,
    scope,
  );
  const absent = new Set(leftOut.filter((i) => canTakeAbsent(decl.params[i]!)));
  const declared = declaredIn(base, member, role, scope);
  const params = decl.params.map((written, i) => {
    if (i === 0) return { ...written, type: self };
    const p = { ...written, type: withKeysOf(written.type, declared?.params?.[i - 1]) };
    return absent.has(i) ? takingAbsent(p) : p;
  });
  const ret = role === 'set' ? decl.ret : resultOf(base, declared, decl, scope);
  const returns = typeKey(ret) !== 'void';
  const cases: { values: number[]; body: Stmt[] }[] = [];
  const isHeld = (cls: string): boolean =>
    cls === base ? !scope.isAbstractStruct(base) : mayHold(cls, sourceFile, scope);
  const refusals = new Map<number, string>();
  for (const t of targets) {
    const written = (cls: string): string => classOfStruct(cls).written;
    const refusal = (unlike: string): string =>
      `"${written(base)}.${member}" runs "${written(t.cls)}.${member}" for a "${written(t.cls)}", ` +
      `which ${unlike}, unlike the one it is called as. This is not supported yet: write ` +
      `both alike, or call it on a value typed "${written(t.cls)}" (Rule 8.9).`;
    const needed: number[] = [];
    const needs = (i: number): void => void needed.push(i);
    const made = leftOut.some((i) => !absent.has(i) && anotherDefault(t.decl, decl, i))
      ? { unlike: ANOTHER_DEFAULT }
      : caseFor(t, { base, params, absent, given, needs, ret, node, sourceFile, scope });
    if (made === undefined) return undefined;
    if ('body' in made) {
      cases.push({ values: [t.tag], body: made.body });
      if (needed.length > 0 && isHeld(t.cls))
        needed.forEach((i) => refusals.set(i, refusals.get(i) ?? refusal(ANOTHER_DEFAULT)));
      continue;
    }
    if (!isHeld(t.cls)) continue;
    pushDiag(diagnostics, sourceFile, node, refusal(made.unlike), TS_CODES.UNSUPPORTED);
    return undefined;
  }
  if (cases.length === 0) return undefined;
  const optional =
    scope
      .classOrigins()
      .find((s) => s.decl.name === base)
      ?.contract?.some((m) => m.name === member && m.optional === true) ?? false;
  if (optional) {
    const zero = returns ? zeroExprOf(ret, scope) : undefined;
    if (returns && zero === undefined) return undefined;
    const have = new Set(targets.map((t) => t.tag));
    hierarchyOf(base, scope.classOrigins()).forEach((_cls, tag) => {
      if (tag === 0 || have.has(tag)) return;
      cases.push({
        values: [tag],
        body: zero === undefined ? [] : [{ s: 'return', expr: zero }],
      });
    });
  }
  const last = cases.pop()!;
  const thisRef: Expr = inout
    ? { op: 'varref', type: self, name: params[0]!.name }
    : { op: 'param', name: params[0]!.name, type: self };
  const built = scope.buildFunction(
    [`tag-dispatch:${role}:${base}:${member}`, ...absent].join(':'),
    `${base}_dispatch_${role}_${emittedMemberName(member)}`,
    `${base}.${member}`,
    [],
    (name) => ({
      name,
      params,
      ret,
      body: [
        {
          s: 'switch',
          scrut: { op: 'member', type: u32T, field: TAG_FIELD, base: thisRef },
          cases,
          defaultBody: last.body,
        },
      ],
    }),
  );
  if (built !== undefined) {
    shareParamDefaults(decl, built);
    if (absent.size > 0) takeAbsentAt(built, [...absent]);
    if (refusals.size > 0) refuseAbsentAt(built, refusals);
  }
  return built;
}

export function firstImplementation(
  base: string,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  role: Role = 'method',
): ReturnType<typeof memberFunctionOf> {
  if (!isTaggedBase(sourceFile, base)) return undefined;
  for (const cls of hierarchyOf(base, scope.classOrigins())) {
    const found = memberFunctionOf(cls, member, role, scope);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function methodOrFirst(
  base: string,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ReturnType<typeof memberFunctionOf> {
  const found =
    memberFunctionOf(base, member, 'method', scope) ??
    firstImplementation(base, member, sourceFile, scope);
  if (found === undefined) memberPicked(base, member, 'method', sourceFile, scope);
  return found;
}

export function dispatchOr(
  base: string,
  member: string,
  decl: FuncDecl,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  given?: number,
): FuncDecl {
  if (!isTaggedBase(sourceFile, base)) {
    memberPicked(base, member, 'method', sourceFile, scope);
    return decl;
  }
  return (
    dispatchDecl(base, member, decl, node, sourceFile, scope, diagnostics, 'method', given) ?? decl
  );
}

export function getterOf(
  base: string,
  member: string,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): ReturnType<typeof memberFunctionOf> {
  const found =
    memberFunctionOf(base, member, 'get', scope) ??
    firstImplementation(base, member, sourceFile, scope, 'get');
  if (found === undefined) return found;
  if (!isTaggedBase(sourceFile, base)) {
    memberPicked(base, member, 'get', sourceFile, scope);
    return found;
  }
  const via = dispatchDecl(base, member, found.decl, node, sourceFile, scope, diagnostics, 'get');
  return via === undefined ? found : { ...found, decl: via };
}

export function emptyContractCall(
  base: string,
  member: string,
  scope: LoweringScope,
): Expr | undefined {
  const declared = scope
    .classOrigins()
    .find((s) => s.decl.name === base)
    ?.contract?.find((m) => m.name === member);
  return declared?.ret === undefined ? undefined : zeroExprOf(declared.ret, scope);
}
