import { SyntaxKind } from 'typescript/ast';
import type { Expression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import { methodOrFirst } from '../../tagged/dispatch.js';
import { methodAtRunTime } from './run-time-copies.js';
import { lowerUserCall } from '../expression-misc.js';
import { flattenedOwner } from './call.js';
import { classFunctionOf, unparen } from './model.js';
import { methodFnName } from '../../joined-names.js';
import { lowerCopyCall, mutatingReceiver } from './mutating.js';
import { reachesInstanceMember, reachesStaticMember } from './member-access.js';
import { emittedCallee } from '../../emitted-callee.js';

export function lowerMethodCallOf(
  site: Expression,
  access: PropertyAccessExpression,
  receiver: Expr | undefined,
  args: readonly Expr[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const obj = access.expression;
  const member = access.name.text;
  const lowered = { lowered: args, written: args.map(() => site) };
  const staticThis =
    receiver === undefined &&
    unparen(obj).kind === SyntaxKind.ThisKeyword &&
    scope.resolve('this') === undefined
      ? scope.staticClass()
      : undefined;
  const owner = receiver === undefined ? (staticThis ?? flattenedOwner(obj, scope)) : undefined;
  if (
    owner !== undefined &&
    (staticThis !== undefined || scope.resolve(owner) === undefined) &&
    scope.structByName(owner) !== undefined
  ) {
    const decl = emittedCallee(scope, methodFnName(sourceFile, owner, emittedMemberName(member)));
    if (decl === undefined) return undefined;
    const cf = classFunctionOf(decl);
    if (cf !== undefined && !reachesStaticMember(cf, owner, access, sourceFile, scope, diagnostics))
      return undefined;
    if (cf?.takesFunctions !== undefined) {
      return lowerCopyCall(
        site,
        cf,
        undefined,
        undefined,
        false,
        sourceFile,
        scope,
        diagnostics,
        false,
        args,
      );
    }
    const shown = `${owner}.${member}`;
    return lowerUserCall(site, decl, sourceFile, scope, diagnostics, { shown, ...lowered });
  }
  const recv = receiver ?? scope.lower.expression(obj, sourceFile, scope, diagnostics);
  if (recv === undefined || recv.type.kind !== 'struct') return undefined;
  const name = recv.type.name;
  const shown = `${authorTypeText(recv.type)}.${member}`;
  const found = methodOrFirst(name, member, sourceFile, scope);
  if (found === undefined) return undefined;
  if (!reachesInstanceMember(found.cf, name, access, sourceFile, scope, diagnostics))
    return undefined;
  const decl = methodAtRunTime(
    found,
    obj,
    name,
    site,
    access.name,
    sourceFile,
    scope,
    diagnostics,
    args.length,
  );
  if (decl === undefined) return undefined;
  if (found.cf.takesFunctions !== undefined) {
    return lowerCopyCall(
      site,
      found.cf,
      obj,
      recv,
      false,
      sourceFile,
      scope,
      diagnostics,
      false,
      args,
    );
  }
  if (found.cf.mutates !== true) {
    return lowerUserCall(site, decl, sourceFile, scope, diagnostics, {
      shown,
      leading: [recv],
      ...lowered,
    });
  }
  if (!scope.calleeReady(decl, site, sourceFile, diagnostics)) return undefined;
  const target = mutatingReceiver(site, obj, shown, sourceFile, scope, diagnostics);
  if (!target) return undefined;
  return lowerUserCall(site, decl, sourceFile, scope, diagnostics, {
    shown,
    leading: [target],
    ...lowered,
  });
}
