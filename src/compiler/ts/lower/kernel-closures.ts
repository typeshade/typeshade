import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { sourceSpanOf } from '../../../core/ir/span.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isRuntimeArray } from '../../../core/passes/kernel-lower-ir.js';
import { collectMutatedRoots, targetRoot } from '../../../core/passes/opt/expr-utils/roots.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { lowerSourceFunctions } from './function.js';
import { inlineKernelMethods, withoutKernelLoops, type KernelInlineGap } from './kernel-methods.js';

const GAP: Readonly<Record<KernelInlineGap['why'], string>> = {
  return:
    'A method on an array that a local function captures hands its elements to a function that ' +
    'returns from inside its body, which is not supported yet: end it with one return.',
  header:
    "A method on an array that a local function captures is called in a loop's header, where it " +
    'would run on every iteration. Read it into a const before the loop.',
};

function writtenIn(f: FuncDecl): Set<string> {
  const out = new Set<string>();
  collectMutatedRoots(f.body, out);
  const visit = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op !== 'call') return;
      x.declRef?.params.forEach((p, i) => {
        const root = p.mode === 'inout' && x.args[i] !== undefined && targetRoot(x.args[i]);
        if (typeof root === 'string') out.add(root);
      });
    });
  for (const s of f.body) eachStmtExpr(s, visit);
  return out;
}

function takeWrittenArraysByReference(closures: readonly FuncDecl[]): void {
  for (let grew = true; grew;) {
    grew = false;
    for (const f of closures) {
      const written = writtenIn(f);
      for (const p of f.params) {
        if (!isRuntimeArray(p.type) || p.mode === 'inout' || !written.has(p.name)) continue;
        p.mode = 'inout';
        grew = true;
      }
    }
  }
}

export function lowerFunctionsWithKernelLoops(
  ...args: Parameters<typeof lowerSourceFunctions>
): FuncDecl[] {
  const [sourceFile, diagnostics] = args;
  const funcs = lowerSourceFunctions(...args);
  const closures = funcs.filter(
    (f) => f.kernel !== true && f.params.some((p) => isRuntimeArray(p.type)),
  );
  for (const f of closures) {
    const gaps: KernelInlineGap[] = [];
    const params = f.params.map((p) => p.name);
    (f as { body: readonly Stmt[] }).body = inlineKernelMethods(f.body, params, gaps, new Map());
    for (const g of gaps)
      diagnostics.push(
        diagnosticAtSpan(
          sourceFile,
          g.at ?? sourceSpanOf(f),
          undefined,
          GAP[g.why],
          TS_CODES.UNSUPPORTED,
        ),
      );
  }
  const kept = withoutKernelLoops(funcs);
  takeWrittenArraysByReference(closures.filter((f) => kept.includes(f)));
  return kept;
}
