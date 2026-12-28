// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { CallExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import { nearestStaticOf } from '../../class-names/static-member.js';
import { writtenOwner } from '../../class-names/static-fields.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { emittedCallee } from '../../emitted-callee.js';
import { heldStatic, reachesHeld } from '../../function-constants/static-holders.js';
import { checkFunctionAccess } from '../class-access/checks.js';
import { lowerUserCall } from '../expression-misc.js';
import { classFunctionOf, MISSING_HALF, superFieldKey, superShadowKey } from './model.js';
import { lowerCopyCall } from './mutating.js';
import { pushDiag } from './push-diag.js';
import { replacedStaticText } from './static-messages.js';

export function setterOnlyCall(
  name: string,
  member: string,
  scope: LoweringScope,
): string | undefined {
  return nearestStaticOf(name, member, scope)?.kind === 'setter'
    ? `"${name}.${member}" has a setter and no getter, so there is nothing to read. Declare ` +
        `"get ${member}()" beside the setter.`
    : undefined;
}

export function lowerStaticSuperCall(
  node: CallExpression,
  callee: PropertyAccessExpression,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const supers = scope.superMethods();
  const shown = `super.${member}`;
  const fieldOwner = supers?.get(superFieldKey(member));
  const held =
    fieldOwner === undefined ? undefined : heldStatic(fieldOwner, member, sourceFile, scope);
  const fn = supers?.get(member);
  const decl =
    held ?? (fn === undefined || fn === MISSING_HALF ? undefined : emittedCallee(scope, fn));
  if (!decl) {
    const why = supers?.has(superShadowKey('setter', member))
      ? `"${shown}" has a setter and no getter above this class, so there is nothing to read.`
      : (replacedStaticText(member, scope) ??
        `Nothing above this class declares a static function "${member}", so "${shown}" ` +
          `names no body.`);
    pushDiag(diagnostics, sourceFile, callee, why);
    return undefined;
  }
  if (held !== undefined && !reachesHeld(callee, held, sourceFile, scope, diagnostics)) {
    return undefined;
  }
  const cf = held === undefined ? classFunctionOf(decl) : undefined;
  if (
    cf !== undefined &&
    !checkFunctionAccess(cf, undefined, callee.name, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  if (cf?.takesFunctions !== undefined) {
    return lowerCopyCall(node, cf, undefined, undefined, false, sourceFile, scope, diagnostics);
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown });
}

export const staticMethodRead = (
  member: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): string | undefined => {
  const owner = scope.superMethods()?.get(superShadowKey('other', member));
  return owner === undefined
    ? undefined
    : `"super.${member}" reads a static method as a value, which is not supported yet: write ` +
        `"${writtenOwner(owner, sourceFile)}.${member}".`;
};
