import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { sourceSpanOf } from '../../../core/ir/span.js';
import { scopedNamesOf, setInlinedScopes, setScopedNames } from '../../../core/ir/scoped-names.js';
import { isMemoryName } from '../../../core/passes/caller-memory.js';
import { isRuntimeArray } from '../../../core/passes/kernel-lower-ir.js';
import { guardKernelBody } from '../../../core/passes/kernel-stores.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan } from '../diagnostic.js';
import { kernelSourceNames } from '../kernel-loops.js';
import { canonicalHandles } from './canonical-handles.js';
import { refuseGetterTestsThatSkipAnEffect } from '../union/getter-tests.js';
import { lowerSourceFunctions } from './function.js';
import { gapSentence, type KernelInlineGap } from './kernel-gap.js';
import { KernelAccess } from './kernel-access.js';
import { guardUnitsLater } from './kernel-guarded.js';
import { inlineKernelMethods, withoutKernelLoops } from './kernel-methods.js';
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

function showUnderTheirRoots(f: FuncDecl, roots: ReadonlyMap<string, string>): void {
  const shown = scopedNamesOf(f)?.map((n) => ({ ...n, ir: roots.get(n.ir ?? '') ?? n.ir }));
  if (shown !== undefined) setScopedNames(f, shown);
}

function writeLoops(f: FuncDecl, access: KernelAccess): readonly KernelInlineGap[] {
  const gaps: KernelInlineGap[] = [];
  const names = new Map<string, string>();
  const params = f.params.map((p) => p.name);
  const inlining = { frame: sourceSpanOf(f), scopes: [] };
  const body = inlineKernelMethods(f.body, params, gaps, names, inlining, access);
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

const sentenceOf = (f: FuncDecl, gap: KernelInlineGap): string =>
  f.kernel === true
    ? gapSentence(
        gap,
        `an array of "${f.name}"`,
        ". On a kernel function's array the function is written into the loop",
      )
    : gapSentence(gap, 'an array that a local function captures', ', which is not supported yet');

export function lowerFunctionsWithKernelLoops(
  ...args: Parameters<typeof lowerSourceFunctions>
): FuncDecl[] {
  const [sourceFile, diagnostics, , bindings = [], structs = [], , , vars = []] = args;
  const funcs = lowerSourceFunctions(...args);
  const names = {
    all: new Set([...bindings, ...vars].map((x) => x.name)),
    handles: new Set(bindings.filter((b) => isMemoryName(b.type)).map((b) => b.name)),
  };
  canonicalHandles(funcs, { structs: structs.map((s) => s.decl), names }, showUnderTheirRoots);
  const closures = funcs.filter(
    (f) => f.kernel !== true && f.params.some((p) => isRuntimeArray(p.type)),
  );
  const kernels = funcs.filter((f) => f.kernel === true);
  takeWrittenArraysByReference(closures);
  const access = new KernelAccess();
  for (const f of [...closures, ...kernels])
    for (const g of writeLoops(f, access))
      diagnostics.push(
        diagnosticAtSpan(
          sourceFile,
          g.at ?? sourceSpanOf(f),
          undefined,
          sentenceOf(f, g),
          TS_CODES.UNSUPPORTED,
        ),
      );
  kernels.forEach(settleKernelBody);
  refuseGetterTestsThatSkipAnEffect(funcs, sourceFile, diagnostics);
  return withoutKernelLoops(funcs);
}
