import type { CallExpression, SourceFile } from 'typescript/ast';
import { isSpreadElement } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { emittedCallee } from '../emitted-callee.js';
import { retargetIntLitCtx } from '../lit-coerce.js';
import { readonlyClassUpcast } from '../class-upcasts.js';
import { lowerIntoPlace } from '../lower/counter-reading.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { declaresParamDefault, requiredParamCount } from '../lower/param-defaults.js';
import { isOptional, logicalTypeKey } from '../optional.js';
import { functionValueSignature } from './registry.js';
import { functionValueMembers, slotLayoutOf } from './state.js';
import { asType } from './widen.js';

interface MemberCount {
  readonly takes: number;
  readonly needs: number;
  readonly hasDefault: (i: number) => boolean;
}

function memberCounts(
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
): readonly MemberCount[] {
  const { name } = held.type as { name: string };
  const { of } = slotLayoutOf(sourceFile, name);
  return functionValueMembers(sourceFile, name).flatMap((member) => {
    const decl = emittedCallee(scope, member);
    const leading = (of.get(member) ?? []).length;
    return decl === undefined
      ? []
      : [
          {
            takes: decl.params.length - leading,
            needs: requiredParamCount(decl, leading),
            hasDefault: (i: number) => declaresParamDefault(decl, leading + i),
          },
        ];
  });
}

export function dropsAnArgument(
  call: CallExpression,
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const passed = call.arguments.length;
  return (
    !isElastic(functionValueSignature(held.type)) &&
    memberCounts(held, sourceFile, scope).some(({ takes }) => takes < passed)
  );
}

export function refusePassedArguments(
  call: CallExpression,
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const { params, ...shape } = functionValueSignature(held.type)!;
  const members = memberCounts(held, sourceFile, scope);
  if (members.length === 0 || isElastic(shape) || call.arguments.some(isSpreadElement)) {
    return false;
  }
  const shown = `"${call.expression.getText(sourceFile)}"`;
  const total = params.length;
  const passed = call.arguments.length;
  const needed = Math.max(
    ...members.map((m) => {
      if (m.takes < total) return total;
      return m.hasDefault(passed) ? Math.min(passed, m.needs) : m.needs;
    }),
  );
  if (passed < needed || passed > total) {
    const count = needed === total ? `expects ${total}` : `takes ${needed} to ${total}`;
    const message = `${shown} ${count} argument(s), got ${passed}.`;
    diagnostics.push(makeDiagnostic(sourceFile, call, message, TS_CODES.ARITY_MISMATCH));
    return true;
  }
  const most = Math.max(...members.map((m) => m.takes));
  for (const [i, arg] of [...call.arguments].entries()) {
    if (i < most) continue;
    const want = params[i]!;
    const said: TsCompilerDiagnostic[] = [];
    const value = scope.withoutTrace(() => {
      const lowered = lowerIntoPlace(arg, want, sourceFile, scope, said);
      if (lowered === undefined) return undefined;
      const fitted = readonlyClassUpcast(
        retargetIntLitCtx(lowered, arg, want),
        want,
        arg,
        scope,
        sourceFile,
      );
      return isOptional(want)
        ? asType(fitted, want, { node: arg, sourceFile, scope, diagnostics: said })
        : fitted;
    });
    const errors = said.filter((d) => d.category === 'error');
    const fits = value !== undefined && logicalTypeKey(value.type) === logicalTypeKey(want);
    if (fits && errors.length === 0) continue;
    const message = `Argument ${i + 1} of ${shown} type mismatch.`;
    const mismatch = makeDiagnostic(sourceFile, call, message, TS_CODES.TYPE_MISMATCH);
    diagnostics.push(...(errors.length > 0 ? errors : [mismatch]));
    return true;
  }
  return false;
}
