import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { structT, u32T, voidT } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { memberFunctionOf } from '../lower/class-access.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { lowerFromTagged } from './convert.js';
import { hierarchyOf, TAG_FIELD } from './hierarchy.js';
import { isTaggedBase } from './state.js';

export function dispatchDecl(
  base: string,
  member: string,
  decl: FuncDecl,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const names = hierarchyOf(base, scope.classOrigins());
  const targets = names.flatMap((cls, tag) => {
    const found = memberFunctionOf(cls, member, 'method', scope);
    return found === undefined ? [] : [{ cls, tag, decl: found.decl }];
  });
  if (targets.length === 0 || targets.every((t) => t.decl.name === decl.name)) return undefined;
  for (const t of targets)
    if (!scope.calleeReady(t.decl, node, sourceFile, diagnostics)) return undefined;
  const self = structT(base);
  const params = decl.params.map((p, i) => (i === 0 ? { ...p, type: self } : p));
  const thisArg: Expr = { op: 'param', name: params[0]!.name, type: self };
  const rest: Expr[] = params.slice(1).map((p) => ({ op: 'param', name: p.name, type: p.type }));
  const returns = typeKey(decl.ret) !== 'void';
  const caseBody = (cls: string, fn: FuncDecl): Stmt[] | undefined => {
    const receiver = cls === base ? thisArg : lowerFromTagged(thisArg, base, cls, scope);
    if (receiver === undefined) return undefined;
    const call: Expr = {
      op: 'call',
      type: fn.ret,
      fn: fn.name,
      declRef: fn,
      args: [receiver, ...rest],
    };
    return returns ? [{ s: 'return', expr: call }] : [{ s: 'call', expr: call } as Stmt];
  };
  const cases: { values: number[]; body: Stmt[] }[] = [];
  for (const t of targets) {
    const body = caseBody(t.cls, t.decl);
    if (body === undefined) return undefined;
    cases.push({ values: [t.tag], body });
  }
  const last = cases.pop()!;
  return scope.buildFunction(
    `tag-dispatch:${base}:${member}`,
    `${base}_dispatch_${member}`,
    `${base}.${member}`,
    [],
    (name) => ({
      name,
      params,
      ret: decl.ret ?? voidT,
      body: [
        {
          s: 'switch',
          scrut: { op: 'member', type: u32T, field: TAG_FIELD, base: thisArg },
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
): ReturnType<typeof memberFunctionOf> {
  if (!isTaggedBase(sourceFile, base)) return undefined;
  for (const cls of hierarchyOf(base, scope.classOrigins())) {
    const found = memberFunctionOf(cls, member, 'method', scope);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function dispatchedDecl(
  base: string,
  member: string,
  decl: FuncDecl,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  return isTaggedBase(sourceFile, base)
    ? dispatchDecl(base, member, decl, node, sourceFile, scope, diagnostics)
    : undefined;
}

export function methodOrFirst(
  base: string,
  member: string,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): ReturnType<typeof memberFunctionOf> {
  return (
    memberFunctionOf(base, member, 'method', scope) ??
    firstImplementation(base, member, sourceFile, scope)
  );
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
  return dispatchedDecl(base, member, decl, node, sourceFile, scope, diagnostics) ?? decl;
}
