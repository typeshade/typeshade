import { isCallExpression, isIdentifier } from 'typescript/ast/is';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { structT, u32T, type ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { emittedMemberName } from '../class-names/member-names.js';
import { classOfStruct, type LoweringScope } from '../context.js';
import { pushDiag } from '../lower/class-methods/push-diag.js';
import { declarationOf } from '../lower/closures.js';
import { defaultNodeOf, shareParamDefaults } from '../lower/param-defaults.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { zeroExprOf } from '../lower/class-methods/construct.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { caseFor, type Target } from './dispatch-case.js';
import { hierarchyOf, TAG_FIELD } from './hierarchy.js';
import { fieldGetter, fieldSetter } from './field-getter.js';
import { mayHold, memberPicked } from './lost-classes.js';
import { isTaggedBase } from './state.js';

export type Role = 'method' | 'get' | 'set';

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

function anotherDefault(target: FuncDecl, decl: FuncDecl, given: number): boolean {
  return decl.params.some(
    (_, i) => i > given && !sameDefault(defaultNodeOf(target, i), defaultNodeOf(decl, i)),
  );
}

function resultOf(
  base: string,
  member: string,
  role: Role,
  decl: FuncDecl,
  scope: LoweringScope,
): ShaderType {
  const declared = scope
    .classOrigins()
    .find((s) => s.decl.name === base)
    ?.contract?.find((m) => m.name === member)?.ret;
  return role !== 'set' && declared?.kind === 'struct' ? declared : decl.ret;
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
  const params = decl.params.map((p, i) => (i === 0 ? { ...p, type: self } : p));
  const ret = resultOf(base, member, role, decl, scope);
  const returns = typeKey(ret) !== 'void';
  const cases: { values: number[]; body: Stmt[] }[] = [];
  for (const t of targets) {
    const made = anotherDefault(t.decl, decl, given)
      ? { unlike: 'gives an argument another default' }
      : caseFor(t, { base, params, ret, node, sourceFile, scope });
    if (made === undefined) return undefined;
    if ('body' in made) {
      cases.push({ values: [t.tag], body: made.body });
      continue;
    }
    if (!mayHold(t.cls, sourceFile, scope)) continue;
    const written = (cls: string): string => classOfStruct(cls).written;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${written(base)}.${member}" runs "${written(t.cls)}.${member}" for a "${written(t.cls)}", ` +
        `which ${made.unlike}, unlike the one it is called as. This is not supported yet: write ` +
        `both alike, or call it on a value typed "${written(t.cls)}" (Rule 8.9).`,
      TS_CODES.UNSUPPORTED,
    );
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
    `tag-dispatch:${role}:${base}:${member}`,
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
  if (built !== undefined) shareParamDefaults(decl, built);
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
