// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { emittedCallee } from '../../emitted-callee.js';
import { heldStatic, reachesHeld } from '../../function-constants/static-holders.js';
import { checkFunctionAccess } from '../class-access/checks.js';
import { inStaticMember } from '../static-field-access.js';
import { functionValueEligible, lowerFunctionValue } from '../../function-values/value.js';
import { lowerUserCall } from '../expression-misc.js';
import {
  classFunctionOf,
  MISSING_HALF,
  superFieldKey,
  superShadowKey,
  type ClassFunction,
} from './model.js';
import { lowerCopyCall } from './mutating.js';
import { pushDiag } from './push-diag.js';
import { replacedStaticText } from './static-messages.js';

interface SuperFunction {
  readonly decl: FuncDecl;
  readonly cf: ClassFunction | undefined;
}

function superFunction(
  callee: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): SuperFunction | 'refused' | undefined {
  const member = callee.name.text;
  const supers = scope.superMethods();
  const fieldOwner = supers?.get(superFieldKey(member));
  const held =
    fieldOwner === undefined ? undefined : heldStatic(fieldOwner, member, sourceFile, scope);
  if (held !== undefined) {
    return reachesHeld(callee, held, sourceFile, scope, diagnostics)
      ? { decl: held, cf: undefined }
      : 'refused';
  }
  const fn = supers?.get(member);
  const decl = fn === undefined || fn === MISSING_HALF ? undefined : emittedCallee(scope, fn);
  if (decl === undefined) return undefined;
  const cf = classFunctionOf(decl);
  return cf === undefined ||
    checkFunctionAccess(cf, undefined, callee.name, sourceFile, scope, diagnostics)
    ? { decl, cf }
    : 'refused';
}

export const callsStaticSuper = (
  callee: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean =>
  callee.expression.kind === SyntaxKind.SuperKeyword &&
  inStaticMember(scope) &&
  superFunction(callee, sourceFile, scope, []) !== undefined;

export function lowerStaticSuperCall(
  node: CallExpression,
  callee: PropertyAccessExpression,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const shown = `super.${member}`;
  const found = superFunction(callee, sourceFile, scope, diagnostics);
  if (found === 'refused') return undefined;
  if (found === undefined) {
    const why = scope.superMethods()?.has(superShadowKey('setter', member))
      ? `"${shown}" has a setter and no getter above this class, so there is nothing to read.`
      : (replacedStaticText(member, scope) ??
        `Nothing above this class declares a static function "${member}", so "${shown}" ` +
          `names no body.`);
    pushDiag(diagnostics, sourceFile, callee, why);
    return undefined;
  }
  const { decl, cf } = found;
  if (cf?.takesFunctions !== undefined) {
    return lowerCopyCall(node, cf, undefined, undefined, false, sourceFile, scope, diagnostics);
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown });
}

export function superFunctionValue(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly value: Expr | undefined } | undefined {
  const shown = node.getText(sourceFile);
  const found = superFunction(node, sourceFile, scope, diagnostics);
  if (found === undefined) return undefined;
  if (found === 'refused') return { value: undefined };
  const { decl, cf } = found;
  if (cf?.takesFunctions !== undefined || !functionValueEligible(decl)) {
    const why =
      `"${shown}" is a function that takes a function or whose types the call decides, and using ` +
      `one as a value through "super" is not supported yet. Call it where its value is needed.`;
    pushDiag(diagnostics, sourceFile, node, why);
    return { value: undefined };
  }
  if (!scope.calleeReady(decl, node, sourceFile, diagnostics)) return { value: undefined };
  return {
    value: lowerFunctionValue(decl, node, sourceFile, scope, diagnostics, undefined, shown),
  };
}
