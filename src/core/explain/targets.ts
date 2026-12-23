import { assembleGlsl, assertTextureSamplerPairs } from '../backends/glsl/assembly.js';
import { glslEs300Backend } from '../backends/glsl/backend.js';
import {
  glslBindingNames,
  glslEntryName,
  lowerForGlsl,
  withPortableLowering,
} from '../backends/glsl/lowering.js';
import { wgslBackend } from '../backends/wgsl.js';
import { lowerForBackend } from '../emit.js';
import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { buildGlCompute } from '../passes/gl-compute.js';
import { isPortableComputeEntry } from '../passes/portable-kernel.js';
import { reachFrom } from '../passes/stage-bindings.js';
import type { MarkedProgram } from './origins.js';

export const PASS_PROGRAM_NOT_REPORTED = 'the WebGL2 pass program of a @compute entry';

export interface EntryProgram {
  readonly module: ModuleDecl;
  readonly functions: readonly FuncDecl[];
}

export type TargetProgram =
  EntryProgram | { readonly refused: string } | { readonly notReported: string };

type RenderPart = (m: ModuleDecl) => ModuleDecl;

const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function programOf(
  program: MarkedProgram,
  module: ModuleDecl,
  entry: FuncDecl,
): EntryProgram | { readonly refused: string } {
  const source = program.originOf(entry)?.fn;
  const lowered = module.funcs.find((f) => program.originOf(f)?.fn === source);
  if (lowered === undefined) return { refused: 'the compiler wrote no program for this entry' };
  const { fns } = reachFrom(module, [lowered]);
  return { module, functions: module.funcs.filter((f) => fns.has(f.name)) };
}

export function wgslPrograms(program: MarkedProgram): (entry: FuncDecl) => TargetProgram {
  try {
    const module = lowerForBackend(program.module, wgslBackend);
    return (entry) => programOf(program, module, entry);
  } catch (e) {
    const refused = reasonOf(e);
    return () => ({ refused });
  }
}

const isDrawn = (f: FuncDecl): boolean => stageOf(f) !== 'compute' || isPortableComputeEntry(f);

function withOnly(module: ModuleDecl, entry: FuncDecl): ModuleDecl {
  const { fns, bindings } = reachFrom(module, [entry]);
  return {
    ...module,
    funcs: module.funcs.filter((f) => fns.has(f.name)),
    bindings: module.bindings.filter((b) => bindings.has(b.name)),
  };
}

function glslProgram(
  program: MarkedProgram,
  authored: ModuleDecl,
  lowered: ModuleDecl,
  entry: FuncDecl,
): TargetProgram {
  assembleGlsl(
    glslEs300Backend.modulePreamble?.(authored) ?? '',
    lowered,
    glslBindingNames(authored),
    stageOf(entry) === 'vertex' ? 'vertex' : 'fragment',
    withPortableLowering(authored),
    glslEntryName(authored, entry.name),
  );
  return programOf(program, lowered, entry);
}

function refusedPair(authored: ModuleDecl, lowered: ModuleDecl): string | undefined {
  const drawn = lowered.funcs.filter((f) => stageOf(f) !== undefined);
  const one = (stage: string): boolean => drawn.filter((f) => stageOf(f) === stage).length === 1;
  if (!one('vertex') || !one('fragment')) return undefined;
  try {
    assertTextureSamplerPairs(lowered, drawn, glslBindingNames(authored));
    return undefined;
  } catch (e) {
    return reasonOf(e);
  }
}

export function glslPrograms(
  program: MarkedProgram,
  renderPart: RenderPart,
): (entry: FuncDecl) => TargetProgram {
  const authored = renderPart(program.module);
  let whole: ModuleDecl | undefined;
  try {
    whole = lowerForGlsl(authored, withPortableLowering(authored));
  } catch {
    whole = undefined;
  }
  const refused = whole === undefined ? undefined : refusedPair(authored, whole);
  return (entry) => {
    try {
      if (!isDrawn(entry)) {
        buildGlCompute(program.module, entry.name);
        return { notReported: PASS_PROGRAM_NOT_REPORTED };
      }
      if (refused !== undefined) return { refused };
      if (whole !== undefined) return glslProgram(program, authored, whole, entry);
      const own = withOnly(authored, entry);
      return glslProgram(program, own, lowerForGlsl(own, withPortableLowering(own)), entry);
    } catch (e) {
      return { refused: reasonOf(e) };
    }
  };
}
