import type { Expression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isPropertyAccessExpression } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { boolT, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { peekingReads } from '../abstract-const.js';
import { hierarchyOf, TAG_FIELD } from './hierarchy.js';

export function optionalMemberTest(
  node: PropertyAccessExpression,
  struct: string,
  base: Expr,
  scope: LoweringScope,
): Expr | 'none' {
  const member = node.name.text;
  const declared = scope
    .classOrigins()
    .find((s) => s.decl.name === struct)
    ?.contract?.find((m) => m.name === member && m.optional === true);
  if (declared === undefined) return 'none';
  const names = hierarchyOf(struct, scope.classOrigins());
  const answering = names.flatMap((cls, tag) =>
    tag > 0 && memberFunctionOf(cls, member, 'method', scope) !== undefined ? [tag] : [],
  );
  const tag: Expr = { op: 'member', type: u32T, field: TAG_FIELD, base };
  const tests: Expr[] = answering.map((i) => ({
    op: 'compare',
    type: boolT,
    cop: '==',
    a: tag,
    b: { op: 'lit', type: u32T, value: i },
  }));
  if (tests.length === 0) return { op: 'lit', type: boolT, value: false };
  if (answering.length === names.length - 1) return { op: 'lit', type: boolT, value: true };
  return tests
    .slice(1)
    .reduce<Expr>((a, b) => ({ op: 'logical', type: boolT, lop: '||', a, b }), tests[0]!);
}

export function optionalMethodPresence(
  tested: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'none' {
  if (!isPropertyAccessExpression(tested)) return 'none';
  const receiver = peekingReads(() =>
    scope.lower.expression(tested.expression, sourceFile, scope, []),
  );
  if (receiver?.type.kind !== 'struct') return 'none';
  const declared = scope
    .classOrigins()
    .find((s) => s.decl.name === (receiver.type as { name: string }).name)
    ?.contract?.some((m) => m.name === tested.name.text && m.optional === true);
  if (declared !== true) return 'none';
  const base = scope.lower.expression(tested.expression, sourceFile, scope, diagnostics);
  return base === undefined
    ? undefined
    : optionalMemberTest(tested, receiver.type.name, base, scope);
}
