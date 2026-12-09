import type { ModuleDecl } from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { spellingsOf } from '../../spelling-plan.js';
import { spellModule } from '../../passes/spell-names.js';
import { sanitizeReservedIdents } from '../glsl-sanitize.js';
import { entryInputNames, inputSlotKey, inputSlots } from './entry-input-names.js';
import { entryGlobals, stageScope } from './stage-scope.js';
import { glslEntryName, lowerForGlsl, withPortableLowering } from './lowering.js';
import type { GlslEmitOptions } from './options.js';

export type VertexInputNames = ReadonlyMap<string, ReadonlyMap<string, string>>;

function namesOver(authored: ModuleDecl, glsl: ModuleDecl): VertexInputNames | undefined {
  const authoredStructs = new Map(authored.structs.map((s) => [s.name, s]));
  const structs = new Map(glsl.structs.map((s) => [s.name, s]));
  const out = new Map<string, ReadonlyMap<string, string>>();
  for (const f of authored.funcs) {
    if (stageOf(f) !== 'vertex') continue;
    const written = glsl.funcs.find((g) => g.name === glslEntryName(authored, f.name));
    if (written === undefined) return undefined;
    const names = entryInputNames(
      written,
      structs,
      'vertex',
      entryGlobals(glsl, stageScope(glsl, [written])),
    );
    const was = inputSlots(f, authoredStructs);
    const now = inputSlots(written, structs);
    if (was.length !== now.length) return undefined;
    out.set(
      f.name,
      new Map(was.map((slot, i) => [inputSlotKey(slot), names.get(inputSlotKey(now[i]!))!])),
    );
  }
  return out;
}

// Why: a module the GLSL tier refuses has no GLSL text, and reflect() describes it without throwing.
function attempt(read: () => VertexInputNames | undefined): VertexInputNames | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

export function glslVertexInputNames(m: ModuleDecl, opts?: GlslEmitOptions): VertexInputNames {
  if (!m.funcs.some((f) => stageOf(f) === 'vertex')) return new Map();
  const plan = spellingsOf(m).glsl;
  const candidates = [
    () => lowerForGlsl(m, withPortableLowering(m, opts)),
    () => sanitizeReservedIdents(spellModule(m, plan, 'glsl'), plan),
    () => m,
  ];
  for (const candidate of candidates) {
    const found = attempt(() => namesOver(m, candidate()));
    if (found !== undefined) return found;
  }
  return new Map();
}
