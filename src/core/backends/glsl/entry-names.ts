import type { FuncDecl, ModuleDecl } from '../../ir/index.js';
import { entryIo } from '../../ir/entry-io.js';
import {
  entryInputNames,
  entryVaryingNames,
  inputSlotKey,
  inputSlots,
} from './entry-input-names.js';
import { entryGlobals, stageScope } from './stage-scope.js';

export type GlslEntryNames = {
  readonly attributes: ReadonlyMap<string, string>;
  readonly varyings: readonly (string | undefined)[];
};

function assertSameCount(what: string, entry: string, authored: number, lowered: number): void {
  if (authored !== lowered)
    throw new Error(
      `glslEntryNames: the lowered entry "${entry}" has ${lowered} ${what}, the authored one ${authored}`,
    );
}

export function glslEntryNames(
  authored: ModuleDecl,
  lowered: ModuleDecl,
  f: FuncDecl,
  stage: 'vertex' | 'fragment',
  written: FuncDecl,
): GlslEntryNames {
  const authoredStructs = new Map(authored.structs.map((s) => [s.name, s]));
  const structs = new Map(lowered.structs.map((s) => [s.name, s]));
  const side = stage === 'vertex' ? 'outputs' : 'inputs';
  assertSameCount(
    side,
    f.name,
    entryIo(f, authoredStructs)[side].length,
    entryIo(written, structs)[side].length,
  );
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
  assertSameCount('input slots', f.name, slotsWas.length, slotsNow.length);
  return {
    varyings,
    attributes: new Map(
      slotsWas.map((slot, i) => {
        const name = names.get(inputSlotKey(slotsNow[i]!));
        if (name === undefined)
          throw new Error(`glslEntryNames: no GLSL name for the input "${inputSlotKey(slot)}"`);
        return [inputSlotKey(slot), name];
      }),
    ),
  };
}
