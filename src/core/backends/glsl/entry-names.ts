import type { FuncDecl, ModuleDecl } from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { entryIo } from '../../ir/entry-io.js';
import { glslEs300Backend } from './backend.js';
import { assembleGlsl } from './assembly.js';
import {
  entryInputNames,
  entryVaryingNames,
  inputSlotKey,
  inputSlots,
} from './entry-input-names.js';
import { entryGlobals, stageScope } from './stage-scope.js';
import { glslBindingNames, glslEntryName, lowerForGlsl, withPortableLowering } from './lowering.js';
import type { GlslEmitOptions } from './options.js';

export type GlslEntryNames = {
  readonly attributes: ReadonlyMap<string, string>;
  readonly varyings: readonly (string | undefined)[];
};

function namesOf(
  authored: ModuleDecl,
  lowered: ModuleDecl,
  f: FuncDecl,
  stage: 'vertex' | 'fragment',
  written: FuncDecl,
): GlslEntryNames | undefined {
  const authoredStructs = new Map(authored.structs.map((s) => [s.name, s]));
  const structs = new Map(lowered.structs.map((s) => [s.name, s]));
  const was = entryIo(f, authoredStructs);
  const now = entryIo(written, structs);
  const side = stage === 'vertex' ? 'outputs' : 'inputs';
  if (was[side].length !== now[side].length) return undefined;
  const varyings = entryVaryingNames(written, structs, stage);
  if (stage === 'fragment') return { attributes: new Map(), varyings };
  const names = entryInputNames(
    written,
    structs,
    'vertex',
    entryGlobals(lowered, stageScope(lowered, [written])),
  );
  const slotsWas = inputSlots(f, authoredStructs);
  const slotsNow = inputSlots(written, structs);
  if (slotsWas.length !== slotsNow.length) return undefined;
  return {
    varyings,
    attributes: new Map(
      slotsWas.map((slot, i) => [inputSlotKey(slot), names.get(inputSlotKey(slotsNow[i]!))!]),
    ),
  };
}

export function glslEntryNames(
  m: ModuleDecl,
  opts?: GlslEmitOptions,
): ReadonlyMap<string, GlslEntryNames> {
  const out = new Map<string, GlslEntryNames>();
  const entries = m.funcs.filter((f) => {
    const stage = stageOf(f);
    return stage === 'vertex' || stage === 'fragment';
  });
  if (entries.length === 0) return out;
  try {
    const o = withPortableLowering(m, opts);
    const lowered = lowerForGlsl(m, o);
    const extHeader = glslEs300Backend.modulePreamble?.(m) ?? '';
    const bindings = glslBindingNames(m);
    for (const f of entries) {
      const stage = stageOf(f) as 'vertex' | 'fragment';
      const written = lowered.funcs.find((g) => g.name === glslEntryName(m, f.name));
      if (written === undefined) continue;
      try {
        assembleGlsl(extHeader, lowered, bindings, stage, o, written.name);
        const names = namesOf(m, lowered, f, stage, written);
        if (names !== undefined) out.set(f.name, names);
      } catch {
        continue;
      }
    }
  } catch {
    return new Map();
  }
  return out;
}
