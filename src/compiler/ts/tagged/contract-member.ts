import type { PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { structT } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { zeroExprOf } from '../lower/class-methods/construct.js';
import { callOf } from '../lower/class-access/accessor-call.js';
import { dispatchDecl } from './dispatch.js';
import { hierarchyOf } from './hierarchy.js';

export function contractGetterRead(
  node: PropertyAccessExpression,
  struct: string,
  base: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'none' {
  const member = node.name.text;
  const declared = scope
    .classOrigins()
    .find((s) => s.decl.name === struct)
    ?.contract?.find((m) => m.name === member && m.kind === 'get');
  if (declared?.ret === undefined) return 'none';
  if (hierarchyOf(struct, scope.classOrigins()).length === 1)
    return zeroExprOf(declared.ret, scope);
  const template: FuncDecl = {
    name: `${struct}.${member}`,
    params: [{ name: 'self', type: structT(struct) }],
    ret: declared.ret,
    body: [],
  };
  const via = dispatchDecl(struct, member, template, node, sourceFile, scope, diagnostics, 'get');
  return via === undefined ? undefined : callOf(via, [base], sourceFile, node);
}
