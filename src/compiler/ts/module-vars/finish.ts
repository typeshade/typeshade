import { logicalTypeKey as typeKey } from '../optional.js';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import { isArrayLiteralExpression } from 'typescript/ast/is';
import type { Expr, ModuleVarDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  LoweringScope,
  authorTypeText,
  refuseModuleName,
  refusedDeclarationsOf,
} from '../context.js';
import { foldConstComponents } from '../loop-bound/const-components.js';
import { reportIntLitRange, retargetDeclaredIntLit } from '../lit-coerce.js';
import { lowerArrayLiteral } from '../lower/expression-array.js';
import { isFoldableConstExpr, writtenModuleName } from '../module-names.js';
import { type StructLookup } from '../optional.js';
import type { VarSite } from './var-site.js';
import { holdsAtomic, wideAtomicInWorkgroup } from './atomic-holders.js';
import { typeRefusal } from './type-refusal.js';
import { diag } from './diagnostic.js';
import { callsHostIn } from '../host-functions/declaration.js';

export function finish(
  decl: VarSite,
  typeNode: Node,
  name: string,
  space: ModuleVarDecl['space'],
  type: ShaderType,
  shown: string,
  asPrivate: string | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  lowered?: Expr,
): ModuleVarDecl | undefined {
  const structsHere: StructLookup = (n) => scope.structByName(n);
  if (space === 'workgroup' && holdsAtomic(type, structsHere, new Set(), true)) {
    diagnostics.push(wideAtomicInWorkgroup(sourceFile, typeNode, name, shown));
    refuse(name, sourceFile, scope);
    return undefined;
  }
  const refusal = typeRefusal(type, space, structsHere);
  if (refusal !== undefined) {
    diagnostics.push(diag(sourceFile, typeNode, `"${name}" cannot be ${shown}: ${refusal}.`));
    refuse(name, sourceFile, scope);
    return undefined;
  }
  if (decl.initializer === undefined) return { name, space, type };
  if (space === 'workgroup') {
    const move =
      asPrivate === undefined ? '' : `, or make it per-invocation: let ${name}: ${asPrivate}`;
    diagnostics.push(
      diag(
        sourceFile,
        decl.initializer,
        `"${name}" is workgroup memory and takes no initializer: it is zero at the start of ` +
          `each workgroup. Assign it inside the entry${move}.`,
      ),
    );
    return undefined;
  }
  const before = diagnostics.length;
  let init: Expr | undefined =
    lowered ??
    (isArrayLiteralExpression(decl.initializer)
      ? lowerArrayLiteral(decl.initializer, type, sourceFile, scope, diagnostics)
      : scope.lower.expression(decl.initializer, sourceFile, scope, diagnostics, type));
  if (!init) {
    refuseIfSilent(name, before, sourceFile, scope, diagnostics);
    return undefined;
  }
  init = retargetDeclaredIntLit(init, decl.initializer, type);
  init = reportIntLitRange(init, decl.initializer, type, sourceFile, diagnostics) ?? init;
  if (typeKey(init.type) !== typeKey(type)) {
    diagnostics.push(
      diag(
        sourceFile,
        decl.initializer,
        `"${name}" is declared ${authorTypeText(type)} but its initializer is ${authorTypeText(init.type)}.`,
      ),
    );
    return undefined;
  }
  const folds =
    (init.op === 'lit' && typeof init.value === 'boolean') ||
    foldConstComponents(init, scope) !== undefined ||
    isFoldableConstExpr(init, scope);
  if (!folds) {
    diagnostics.push(
      diag(sourceFile, decl.initializer, notConstantMessage(decl, decl.initializer, sourceFile)),
    );
    refuse(name, sourceFile, scope);
    return undefined;
  }
  return { name, space, type, init };
}

export const notConstantMessage = (
  decl: VarSite,
  init: Expression,
  sourceFile: SourceFile,
): string =>
  `"${writtenModuleName(decl, sourceFile)}" needs a constant initializer (a literal, a module ` +
  `const, arithmetic or a math builtin over those); "${init.getText(sourceFile)}" is not one. ` +
  (callsHostIn(init, sourceFile)
    ? `It calls a function the host supplies: call it inside a function.`
    : `Assign it inside the entry.`);

export function refuse(name: string, sourceFile: SourceFile, scope: LoweringScope): void {
  refusedDeclarationsOf(scope.calleeTable()).add(name);
  refuseModuleName(sourceFile, name);
}

export function refuseIfSilent(
  name: string,
  before: number,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: readonly TsCompilerDiagnostic[],
): void {
  if (diagnostics.length === before && diagnostics.some((d) => d.category === 'error')) {
    refuse(name, sourceFile, scope);
  }
}
