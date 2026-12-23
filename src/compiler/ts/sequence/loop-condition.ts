// Implements: Rule 7.9

import type { SourceFile } from 'typescript/ast';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { HOST_STATE } from '../../../core/passes/effects.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';

type Call = Extract<Expr, { op: 'call' }>;

export interface LoopProbe {
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
  hasWrite(e: Expr): boolean;
  writesOf(x: Call): ReadonlySet<string>;
  readsAny(e: Expr, written: ReadonlySet<string>): boolean;
}

export function checkLoop(s: Extract<Stmt, { s: 'for' }>, probe: LoopProbe): void {
  if (!refuseHostInUpdate(s, probe)) checkLoopCondition(s.cond, probe);
}

const shownCall = (call: Call | undefined, probe: LoopProbe, otherwise: string): string => {
  const span = call?.span;
  return span === undefined
    ? otherwise
    : probe.sourceFile.text.slice(span.start, span.start + span.length);
};

function firstCall(e: Expr, is: (x: Call) => boolean): Call | undefined {
  let found: Call | undefined;
  eachExpr(e, (x) => {
    if (found === undefined && x.op === 'call' && is(x)) found = x;
  });
  return found;
}

const reachesHost = (probe: LoopProbe, x: Call): boolean => probe.writesOf(x).has(HOST_STATE);

function refuseHostInUpdate(s: Extract<Stmt, { s: 'for' }>, probe: LoopProbe): boolean {
  let call: Call | undefined;
  eachStmtExpr(
    s.update,
    (e) => (call ??= firstCall(e, (x) => reachesHost(probe, x))),
    () => {},
  );
  if (call === undefined) return false;
  probe.diagnostics.push(
    diagnosticAtSpan(
      probe.sourceFile,
      call.span,
      undefined,
      `A loop update runs "${shownCall(call, probe, `${call.fn}()`)}", and a call that reaches a ` +
        `function the host supplies is not supported yet there. Call it at the end of the body.`,
      TS_CODES.LOOP_BOUND,
    ),
  );
  return true;
}

function checkLoopCondition(cond: Expr, probe: LoopProbe): void {
  if (!probe.hasWrite(cond)) return;
  if (cond.op === 'compare' && probe.hasWrite(cond.a) !== probe.hasWrite(cond.b)) {
    const [call, other] = probe.hasWrite(cond.a) ? [cond.a, cond.b] : [cond.b, cond.a];
    if (
      call.op === 'call' &&
      !call.args.some((a) => probe.hasWrite(a)) &&
      !probe.readsAny(other, probe.writesOf(call))
    ) {
      return;
    }
  }
  const first = firstCall(cond, (x) => probe.writesOf(x).size > 0);
  const span = first?.span;
  const text = shownCall(first, probe, 'a call that writes');
  const what =
    first === undefined || !reachesHost(probe, first)
      ? 'a call that writes'
      : first.host === true
        ? 'a call of a function the host supplies'
        : 'a call that reaches a function the host supplies';
  probe.diagnostics.push(
    diagnosticAtSpan(
      probe.sourceFile,
      span,
      undefined,
      `A while condition runs "${text}" on every iteration, and ${what} can stand ` +
        `there only as one side of the comparison. Compare the call alone against the bound, ` +
        `or call it into a let at the end of the body and compare that.`,
      TS_CODES.LOOP_BOUND,
    ),
  );
}
