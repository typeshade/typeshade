import type { PropertyDeclaration, SourceFile, VariableDeclaration } from 'typescript/ast';
import type { ConstDecl, Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { Binding } from '../binding-model.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import {
  LoweringScope,
  authorTypeText,
  refuseModuleName,
  refusedDeclarationsOf,
} from '../context.js';
import { listBinding } from '../lower/expression-array/list-values.js';
import { foldDoubles } from '../module-const-f64.js';
import { isFoldableValueExpr } from '../module-names.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { isPartOfConstant } from './constant-part.js';
import { constantShown } from './constant-shown.js';
import { isValueExprType } from './value-expr-type.js';

type ConstSite = VariableDeclaration | PropertyDeclaration;

export function valueExprConst(
  name: string,
  decl: ConstSite,
  init: Expr,
  annotated: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  valueExprs: ReadonlyMap<string, Expr>,
  constant: Pick<Binding, 'abstract'>,
): ConstDecl | undefined {
  const type = annotated ?? init.type;
  if (annotated && typeKey(annotated) !== typeKey(init.type)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" is declared ${authorTypeText(annotated)} but its value is ${authorTypeText(init.type)}.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return undefined;
  }
  const refuse = (message: string): undefined => {
    diagnostics.push(makeDiagnostic(sourceFile, decl, message, TS_CODES.TYPE_MISMATCH));
    refusedDeclarationsOf(scope.calleeTable()).add(name);
    refuseModuleName(sourceFile, name);
    return undefined;
  };
  const notConstant =
    `${constantShown(decl, sourceFile)} must be constant: a literal, a whole earlier module ` +
    `const, a constructor over those, or arithmetic over those. ` +
    `It may call a math builtin over those, but not a declared function or a derivative, ` +
    `and it cannot read a resource, or take a component, field or element inside a larger expression.`;
  const value = foldDoubles(init, scope);
  const isConstant = (e: Expr): boolean => isFoldableValueExpr(e, scope, valueExprs);
  if (value === undefined || !(isConstant(value) || isPartOfConstant(value, isConstant))) {
    return refuse(notConstant);
  }
  if (!isValueExprType(type)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        `Module const "${name}" must be a foldable scalar (literal or const expression), ` +
          `or a whole vector or array built from them; ${authorTypeText(type)} is neither.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return undefined;
  }
  scope.define({
    kind: 'module',
    name,
    type,
    mutable: false,
    valueExpr: value,
    ...listBinding(value),
    ...constant,
  });
  scope.recordDeclaration(sourceFile, decl.name, { name, kind: 'const', type });
  return { name, type, wgslValue: 0, cpuValue: type.kind === 'scalar' ? NaN : 0, valueExpr: value };
}
