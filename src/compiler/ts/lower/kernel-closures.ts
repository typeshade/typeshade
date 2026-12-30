import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { sourceSpanOf } from '../../../core/ir/span.js';
import { setInlinedScopes } from '../../../core/ir/scoped-names.js';
import { isRuntimeArray } from '../../../core/passes/kernel-lower-ir.js';
import { guardKernelBody } from '../../../core/passes/kernel-stores.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { kernelSourceNames } from '../kernel-loops.js';
import { refuseGetterTestsThatSkipAnEffect } from '../union/getter-tests.js';
import { lowerSourceFunctions } from './function.js';
import { KernelAccess } from './kernel-access.js';
import { guardUnitsLater } from './kernel-guarded.js';
import {
  gapSentence,
  inlineKernelMethods,
  withoutKernelLoops,
  type KernelInlineGap,
} from './kernel-methods.js';
import { countPushedLengths, pushedParams } from './kernel-push.js';

function takeWrittenArraysByReference(closures: readonly FuncDecl[]): void {
  for (let grew = true; grew;) {
    grew = false;
    const access = new KernelAccess();
    for (const f of closures) {
      const written = access.writtenBy(f);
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
  const inlining = { frame: sourceSpanOf(f), scopes: [] };
  const body = inlineKernelMethods(f.body, params, gaps, names, inlining);
  (f as { body: readonly Stmt[] }).body = body;
  const source = kernelSourceNames.get(f);
  if (source !== undefined)
    kernelSourceNames.set(f, { ...source, locals: new Map([...source.locals, ...names]) });
  setInlinedScopes(f, inlining.scopes);
  return gaps;
}

function settleKernelBody(f: FuncDecl): void {
  const body = countPushedLengths(f.body, pushedParams(f.body));
  const guarded = guardKernelBody({ params: f.params, body });
  (f as { body: readonly Stmt[] }).body = guardUnitsLater(guarded);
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
  takeWrittenArraysByReference(closures);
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
  refuseGetterTestsThatSkipAnEffect(funcs, sourceFile, diagnostics);
  return withoutKernelLoops(funcs);
}
