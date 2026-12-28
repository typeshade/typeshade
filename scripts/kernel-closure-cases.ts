import { compile } from '../src/compiler/ts/compile.js';
import type { ModuleDecl } from '../src/core/ir/index.js';
import { createTypeshadeLanguageService } from '../src/language-service/service.js';
import type { KernelCorpus } from '../src/core/testing/random-ir.js';

const SOURCE = `"use typeshade";
class Cell { kind: u32 = 0; w: f32 = 0.; spare: f32 = 0.; }
function twice(k: u32, read: (index: u32) => f32): f32 { return read(k) + read(k / 2); }
export function closureRead(xs: array<f32>, ys: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const at = (k: u32): f32 => { let s = 0.; for (let d: u32 = 1; d < 5; d++) { s += xs[k / d] - ys[k / d]; } return s; };
    out[i] = at(i) + at(i / 2);
  }
}
export function closureNested(xs: array<f32>, ys: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const at = (k: u32): f32 => { if (xs[k] > ys[k]) { return xs[k]; } return ys[k / 2]; };
    const both = (k: u32): f32 => {
      const less = (j: u32): f32 => at(j) - xs[j];
      return less(k) + at(k / 3);
    };
    out[i] = both(i);
  }
}
export function closurePassed(xs: array<f32>, ys: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = twice(i, (k: u32): f32 => xs[k]) - twice(i, (k: u32): f32 => ys[k]);
  }
}
export function closureStructs(xs: array<Cell>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const weight = (k: u32): f32 => { if (xs[k].kind % 2 == 0) { return xs[k].w; } return 1.; };
    out[i] = weight(i) + weight(i / 2);
  }
}
export function closureHidden(xs: array<f32>, ys: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const at = (k: u32): f32 => (xs[k] > ys[k] ? xs[k] : 0.5);
    const mixed = (xs: u32): f32 => {
      let s = at(xs) + ys[xs];
      { const ys = 3.; for (let d: u32 = 1; d < 4; d++) { s += at(xs / d) * ys; } }
      return s + ys[xs / 2];
    };
    out[i] = mixed(i);
  }
}
export function closureMethods(xs: array<f32>, ys: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const above = (k: u32): f32 => (ys.some((y) => y > xs[k]) ? 1. : 0.);
    out[i] = above(i) + f32(xs.findIndex((x) => x == xs[i / 2])) + f32(ys.length);
  }
}
`;

export const KERNEL_CLOSURES = [
  'closureRead',
  'closureNested',
  'closurePassed',
  'closureStructs',
  'closureHidden',
  'closureMethods',
] as const;

const COLLECTIONS = `"use typeshade";
export function closureMap(out: array<f32>, m: Map<u32, f32>, xs: array<f32>) {
  const size = (): u32 => m.size;
  for (let i: u32 = 0; i < size(); i++) {
    const at = (k: u32): f32 => (m.has(k) ? m.get(k)! : xs[k]);
    out[i] = at(i) + at(i / 2) + f32(size());
  }
}
export function closureSet(out: array<f32>, s: Set<i32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const has = (k: i32): bool => s.has(k);
    out[i] = has(i32(i)) && !has(-1) ? 1. : 0.;
  }
}
`;

export const KERNEL_COLLECTION_CLOSURES = ['closureMap', 'closureSet'] as const;

function moduleOf(source: string): ModuleDecl {
  const result = compile(source, { fileName: 'kernel-closures.shade.ts' });
  const editor = createTypeshadeLanguageService();
  editor.openDocument('kernel-closures.shade.ts', source);
  const said = editor.getDiagnostics('kernel-closures.shade.ts');
  editor.closeDocument('kernel-closures.shade.ts');
  if (result.diagnostics.length > 0 || said.length > 0)
    throw new Error('kernel closures: the source disagrees with the compiler or the editor');
  return result.module;
}

export const kernelClosureModule = (): ModuleDecl => moduleOf(SOURCE);

export const kernelCollectionClosureModule = (): ModuleDecl => moduleOf(COLLECTIONS);

/** The kernels that read a whole array in every iteration: n² steps for the oracle. */
const QUADRATIC: ReadonlySet<string> = new Set(['closureMethods']);

export function kernelClosureCorpus(): KernelCorpus[] {
  const module = kernelClosureModule();
  return KERNEL_CLOSURES.flatMap((kernel, k) =>
    [0, 1].map((seed): KernelCorpus => ({
      module,
      seed: 13000 + k * 10 + seed,
      features: { closure: 1, ...(QUADRATIC.has(kernel) ? { quadratic: 1 } : {}) },
      kernel,
      arrays: module.funcs
        .find((f) => f.name === kernel)!
        .params.map((p) => ({
          name: p.name,
          elem: (p.type as { elem: KernelCorpus['arrays'][number]['elem'] }).elem,
          role: p.name === 'out' ? 'out' : 'in',
        })),
    })),
  );
}
