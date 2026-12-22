import type ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { foldConstComponents } from '../loop-bound/const-components.js';
import { foldDoubles } from '../module-const-f64.js';
import { isFoldableConstExpr, writtenModuleName } from '../module-names.js';
import type { VarSite } from './var-site.js';

export const notConstantMessage = (
  decl: VarSite,
  init: ts.Expression,
  sourceFile: ts.SourceFile,
): string =>
  `"${writtenModuleName(decl, sourceFile)}" needs a constant initializer (a literal, a module ` +
  `const, arithmetic or a math builtin over those); "${init.getText(sourceFile)}" is not one. ` +
  `Assign it inside the entry.`;

export function constantInitializer(
  decl: VarSite,
  written: ts.Expression,
  init: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): Expr | string {
  const constant =
    (init.op === 'lit' && typeof init.value === 'boolean') ||
    foldConstComponents(init, scope) !== undefined ||
    isFoldableConstExpr(init, scope);
  return (
    (constant ? foldDoubles(init, scope) : undefined) ??
    notConstantMessage(decl, written, sourceFile)
  );
}
