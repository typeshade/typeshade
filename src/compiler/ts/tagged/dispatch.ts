import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { structT, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { zeroExprOf } from '../lower/class-methods/construct.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { lowerFromTagged } from './convert.js';
import { declaredFieldsOf, hierarchyOf, TAG_FIELD } from './hierarchy.js';
import { fieldGetter, fieldSetter } from './field-getter.js';
import { memberPicked } from './lost-classes.js';
import { isTaggedBase } from './state.js';

export type Role = 'method' | 'get' | 'set';

interface Target {
  readonly cls: string;
  readonly tag: number;
  readonly decl: FuncDecl;
}

function writeBack(
  base: string,
  cls: string,
  scope: LoweringScope,
  selfName: string,
  tmp: string,
): Stmt[] {
  const self = structT(base);
  const own = structT(cls);
  const structs = scope.classOrigins();
  const from = structs.find((s) => s.decl.name === cls);
  const to = structs.find((s) => s.decl.name === base);
  return (from === undefined ? [] : declaredFieldsOf(from)).map((f) => {
    const hit = to?.unionFields?.find((u) => u.cls === cls && u.field === f.name);
    return {
      s: 'assign',
      target: {
        op: 'member',
        type: f.type,
        field: hit?.name ?? f.name,
        base: { op: 'varref', type: self, name: selfName },
      },
      expr: {
        op: 'member',
        type: f.type,
        field: f.name,
        base: { op: 'varref', type: own, name: tmp },
      },
    } as Stmt;
  });
}

function caseBody(
  t: Target,
  base: string,
  scope: LoweringScope,
  params: FuncDecl['params'],
  inout: boolean,
  returns: boolean,
): Stmt[] | undefined {
  const self = structT(base);
  const selfName = params[0]!.name;
  const thisArg: Expr = inout
    ? { op: 'varref', type: self, name: selfName }
    : { op: 'param', name: selfName, type: self };
  const rest: Expr[] = params.slice(1).map((p) => ({ op: 'param', name: p.name, type: p.type }));
  const call = (receiver: Expr): Expr => ({
    op: 'call',
    type: t.decl.ret,
    fn: t.decl.name,
    declRef: t.decl,
    args: [receiver, ...rest],
  });
  const finish = (c: Expr): Stmt => (returns ? { s: 'return', expr: c } : { s: 'call', expr: c });
  if (t.cls === base) return [finish(call(thisArg))];
  const lifted = lowerFromTagged(thisArg, base, t.cls, scope);
  if (lifted === undefined) return undefined;
  if (!inout) return [finish(call(lifted))];
  const tmp = `${selfName}_as_${t.cls}`;
  const own = structT(t.cls);
  const tmpRef: Expr = { op: 'varref', type: own, name: tmp };
  const back = writeBack(base, t.cls, scope, selfName, tmp);
  const run: Stmt[] = [{ s: 'var', name: tmp, type: own, init: lifted }];
  if (returns) {
    run.push({ s: 'var', name: `${tmp}_result`, type: t.decl.ret, init: call(tmpRef) }, ...back);
    run.push({ s: 'return', expr: { op: 'varref', type: t.decl.ret, name: `${tmp}_result` } });
  } else run.push({ s: 'call', expr: call(tmpRef) }, ...back);
  return run;
}

export function dispatchDecl(
  base: string,
  member: string,
  decl: FuncDecl,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  role: Role = 'method',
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
  if (!contract && targets.every((t) => t.decl.name === decl.name)) return undefined;
  for (const t of targets)
    if (!scope.calleeReady(t.decl, node, sourceFile, diagnostics)) return undefined;
  const self = structT(base);
  const inout = decl.params[0]?.mode === 'inout';
  const params = decl.params.map((p, i) => (i === 0 ? { ...p, type: self } : p));
  const returns = typeKey(decl.ret) !== 'void';
  const cases: { values: number[]; body: Stmt[] }[] = [];
  for (const t of targets) {
    const body = caseBody(t, base, scope, params, inout, returns);
    if (body === undefined) return undefined;
    cases.push({ values: [t.tag], body });
  }
  const optional =
    scope
      .classOrigins()
      .find((s) => s.decl.name === base)
      ?.contract?.some((m) => m.name === member && m.optional === true) ?? false;
  if (optional) {
    const zero = returns ? zeroExprOf(decl.ret, scope) : undefined;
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
  return scope.buildFunction(
    `tag-dispatch:${role}:${base}:${member}`,
    `${base}_dispatch_${role}_${member}`,
    `${base}.${member}`,
    [],
    (name) => ({
      name,
      params,
      ret: decl.ret,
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
}

export function firstImplementation(
  base: string,
  member: string,
  sourceFile: ts.SourceFile,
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
  sourceFile: ts.SourceFile,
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
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl {
  if (!isTaggedBase(sourceFile, base)) {
    memberPicked(base, member, 'method', sourceFile, scope);
    return decl;
  }
  return dispatchDecl(base, member, decl, node, sourceFile, scope, diagnostics) ?? decl;
}

export function getterOf(
  base: string,
  member: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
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
