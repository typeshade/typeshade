import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { sourceSpanOf } from '../../../core/ir/span.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { isRuntimeArray } from '../../../core/passes/kernel-lower-ir.js';
import { guardKernelBody } from '../../../core/passes/kernel-stores.js';
import { collectMutatedRoots, targetRoot } from '../../../core/passes/opt/expr-utils/roots.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { kernelSourceNames } from '../kernel-loops.js';
import { lowerSourceFunctions } from './function.js';
import {
  gapSentence,
  inlineKernelMethods,
  withoutKernelLoops,
  type KernelInlineGap,
} from './kernel-methods.js';
import { countPushedLengths, pushedParams } from './kernel-push.js';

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

function writeLoops(f: FuncDecl): readonly KernelInlineGap[] {
  const gaps: KernelInlineGap[] = [];
  const names = new Map<string, string>();
  const params = f.params.map((p) => p.name);
  const body = inlineKernelMethods(f.body, params, gaps, names);
  (f as { body: readonly Stmt[] }).body = body;
  const source = kernelSourceNames.get(f);
  if (source !== undefined)
    kernelSourceNames.set(f, { ...source, locals: new Map([...source.locals, ...names]) });
  return gaps;
}

function settleKernelBody(f: FuncDecl): void {
  const body = countPushedLengths(f.body, pushedParams(f.body));
  (f as { body: readonly Stmt[] }).body = guardKernelBody({ params: f.params, body });
}

const sentenceOf = (f: FuncDecl, why: KernelInlineGap['why']): string =>
  f.kernel === true
    ? gapSentence(
        why,
        `an array of "${f.name}"`,
        ". On a kernel function's array the function is written into the loop",
      )
    : gapSentence(why, 'an array that a local function captures', ', which is not supported yet');

export function lowerFunctionsWithKernelLoops(
  ...args: Parameters<typeof lowerSourceFunctions>
): FuncDecl[] {
  const [sourceFile, diagnostics] = args;
  const funcs = lowerSourceFunctions(...args);
  const closures = funcs.filter(
    (f) => f.kernel !== true && f.params.some((p) => isRuntimeArray(p.type)),
  );
  const kernels = funcs.filter((f) => f.kernel === true);
  for (const f of [...closures, ...kernels])
    for (const g of writeLoops(f))
      diagnostics.push(
        diagnosticAtSpan(
          sourceFile,
          g.at ?? sourceSpanOf(f),
          undefined,
          sentenceOf(f, g.why),
          TS_CODES.UNSUPPORTED,
        ),
      );
  kernels.forEach(settleKernelBody);
  const kept = withoutKernelLoops(funcs);
  takeWrittenArraysByReference(closures.filter((f) => kept.includes(f)));
  return kept;
}
