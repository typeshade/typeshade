import { assembleGlsl, assertTextureSamplerPairs, joinGlsl } from '../backends/glsl/assembly.js';
import { readOverridesAsConstants } from '../backends/glsl/override-macros.js';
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
import { spellModule } from '../passes/spell-names.js';
import { reachFrom } from '../passes/stage-bindings.js';
import { spellingsOf } from '../spelling-plan.js';
import { charactersOf, glslWriter, wgslWriter, type Characters } from './characters.js';
import { recordingInlinedCalls, type InlinedCalls } from './inlined.js';
import type { MarkedProgram } from './origins.js';
import type { Owner, Owners } from './owners.js';
import { sharesOf, type Shares, type Write } from './shares.js';

export const PASS_PROGRAM_NOT_REPORTED = 'the WebGL2 pass program of a @compute entry';

export interface EntryProgram {
  readonly entry: FuncDecl;
  readonly module: ModuleDecl;
  readonly functions: readonly FuncDecl[];
  readonly characters: Characters;
  readonly inlinedCalls: ReadonlyMap<Owner, number>;
}

export type TargetProgram =
  EntryProgram | { readonly refused: string } | { readonly notReported: string };

type RenderPart = (m: ModuleDecl) => ModuleDecl;

const reasonOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

class Lowered {
  private readonly shares = new Map<FuncDecl, Shares>();

  constructor(
    private readonly program: MarkedProgram,
    private readonly owners: Owners,
    readonly module: ModuleDecl,
    private readonly inlinedCalls: InlinedCalls,
  ) {}

  entryLike(entry: FuncDecl): FuncDecl | undefined {
    const source = this.program.originOf(entry)?.fn;
    return this.module.funcs.find((f) => this.program.originOf(f)?.fn === source);
  }

  programOf(entry: FuncDecl, write: Write, text?: string): EntryProgram {
    const { fns } = reachFrom(this.module, [entry]);
    const functions = this.module.funcs.filter((f) => fns.has(f.name));
    const shares = functions.map((f) => {
      const known = this.shares.get(f) ?? sharesOf(f, write, this.owners);
      this.shares.set(f, known);
      return known;
    });
    return {
      entry,
      module: this.module,
      functions,
      characters: charactersOf(shares, text),
      inlinedCalls: this.inlinedCalls(entry),
    };
  }
}

const NO_PROGRAM = { refused: 'the compiler wrote no program for this entry' };

function lowered(program: MarkedProgram, owners: Owners, lower: () => ModuleDecl): Lowered {
  const { lowered: module, inlinedCalls } = recordingInlinedCalls(program, owners, lower);
  return new Lowered(program, owners, module, inlinedCalls);
}

export function wgslPrograms(
  program: MarkedProgram,
  owners: Owners,
): (entry: FuncDecl) => TargetProgram {
  let whole: Lowered;
  try {
    whole = lowered(program, owners, () => {
      const module = lowerForBackend(program.module, wgslBackend);
      return spellModule(module, spellingsOf(module).wgsl, 'wgsl');
    });
  } catch (e) {
    const refused = reasonOf(e);
    return () => ({ refused });
  }
  const write = wgslWriter(whole.module);
  return (source) => {
    const entry = whole.entryLike(source);
    return entry === undefined ? NO_PROGRAM : whole.programOf(entry, write);
  };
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

interface Written {
  readonly whole: Lowered;
  readonly entry: FuncDecl;
  readonly text: string;
}

type NotWritten = Exclude<TargetProgram, EntryProgram>;

function writtenGlsl(authored: ModuleDecl, whole: Lowered, source: FuncDecl): Written | NotWritten {
  const entry = whole.entryLike(source);
  if (entry === undefined) return NO_PROGRAM;
  const text = joinGlsl(
    assembleGlsl(
      glslEs300Backend.modulePreamble?.(authored) ?? '',
      whole.module,
      glslBindingNames(authored),
      stageOf(source) === 'vertex' ? 'vertex' : 'fragment',
      withPortableLowering(authored),
      glslEntryName(authored, source.name),
    ),
  );
  return { whole, entry, text };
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
  owners: Owners,
  renderPart: RenderPart,
): (entry: FuncDecl) => TargetProgram {
  const authored = renderPart(program.module);
  const lower = (m: ModuleDecl): Lowered =>
    lowered(
      program,
      owners,
      () => readOverridesAsConstants(lowerForGlsl(m, withPortableLowering(m))).module,
    );
  let whole: Lowered | undefined;
  try {
    whole = lower(authored);
  } catch {
    whole = undefined;
  }
  const refused = whole === undefined ? undefined : refusedPair(authored, whole.module);
  const written = (entry: FuncDecl): Written | NotWritten => {
    try {
      if (!isDrawn(entry)) {
        buildGlCompute(program.module, entry.name);
        return { notReported: PASS_PROGRAM_NOT_REPORTED };
      }
      if (refused !== undefined) return { refused };
      if (whole !== undefined) return writtenGlsl(authored, whole, entry);
      const own = withOnly(authored, entry);
      return writtenGlsl(own, lower(own), entry);
    } catch (e) {
      return { refused: reasonOf(e) };
    }
  };
  return (source) => {
    const out = written(source);
    if (!('text' in out)) return out;
    return out.whole.programOf(out.entry, glslWriter(out.whole.module, out.entry), out.text);
  };
}
