import { spellingsOf } from '../spelling-plan.js';
import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { texturePairs } from '../passes/texture-pairs.js';
import type { EmitOptions } from '../emit.js';
import type { DrawBinding } from '../host-entry.js';
import { ownGlsl, type GlslSources } from './glsl-entries.js';

/** One stage's GLSL ES 3.00 program of entry `f`, and the names a draw binds it by. */
export function glStageOf(
  m: ModuleDecl,
  f: FuncDecl,
  stage: 'vertex' | 'fragment',
  bindings: readonly DrawBinding[],
  closure: ReadonlySet<string>,
  byName: ReadonlyMap<string, FuncDecl>,
  declaredFns: ReadonlySet<string>,
  emit: EmitOptions | undefined,
  dataTextures: ReadonlySet<string> | undefined,
  sources: GlslSources | undefined,
  texturesMayDrop: boolean,
):
  | {
      readonly source: string;
      readonly blocks: Record<string, string>;
      readonly samplers: Record<string, string | null>;
      readonly data?: readonly string[];
    }
  | { none: string } {
  // A read-only storage array is a data texture where the reader can upload one (`data`).
  const storage = bindings.find(
    (b) => b.space === 'storage' && !(dataTextures?.has(b.name) ?? false),
  );
  if (storage !== undefined)
    return {
      none: `it reaches the storage binding "${storage.name}", and the WebGL2 tier does not support a storage binding in a draw yet`,
    };
  const emitted = sources ?? ownGlsl(m, f, stage, closure, emit);
  const failed = [emitted.shipped, emitted.text].find((v) => v instanceof Error);
  if (failed !== undefined)
    return { none: `the GLSL backend refuses it: ${failed.message.replace(/\.$/, '')}` };
  const shipped = emitted.shipped as string;
  const text = emitted.text as string;
  const blocks: Record<string, string> = {};
  const samplers: Record<string, string | null> = {};
  const data: string[] = [];
  // The names the text declares: the GLSL spelling of each binding (Proposal 0070, C7). The maps
  // below stay keyed by the authored name the host binds by.
  const glslBindings = spellingsOf(m).glsl.bindings;
  const gl = (n: string): string => glslBindings.get(n) ?? n;
  const declared = new Set<string>();
  const sampled = (name: string): boolean =>
    new RegExp(`uniform (?:\\w+ )*[iu]?sampler2D(?:Array)?(?:Shadow)? ${name};`).test(text);
  for (const b of bindings) {
    if (b.space === 'uniform') {
      const g = gl(b.name);
      const u = new RegExp(`uniform (\\w+) \\{[^}]*\\} ${g};`).exec(text);
      if (u === null) {
        // A stage that reads no field of the binding declares no block for it.
        if (!new RegExp(`\\b${g}\\b`).test(text)) continue;
        return { none: `its GLSL declares no uniform block for "${b.name}"` };
      }
      blocks[b.name] = u[1]!;
      declared.add(g);
    } else if (b.space === 'storage') {
      if (!sampled(gl(b.name))) continue;
      data.push(b.name);
      declared.add(gl(b.name));
    } else if (b.space === 'texture') {
      const g = gl(b.name);
      const has = sampled(g);
      // The guard is bound only where the program reads it.
      if (!has && ('guard' in b || (texturesMayDrop && !new RegExp(`\\b${g}\\b`).test(text))))
        continue;
      if (!has) return { none: `its GLSL declares no sampler2D for "${b.name}"` };
      declared.add(gl(b.name));
    }
  }
  // GLSL ES 3.00 fuses a texture with its sampler: each texture takes the one sampler its
  // calls pass it, so the WebGL2 tier can set that sampler's filter and address on it.
  const pairs = texturePairs(
    closure,
    byName,
    declaredFns,
    new Set(m.bindings.map((b) => b.name)),
    true,
  );
  for (const b of bindings) {
    if (b.space !== 'texture' || !declared.has(gl(b.name))) continue;
    const with_ = [...(pairs.get(b.name) ?? [])];
    if (with_.length > 1)
      return {
        none: `it samples "${b.name}" with ${with_.map((n) => `"${n}"`).join(' and ')}, and a texture with more than one sampler is not supported yet on the WebGL2 tier`,
      };
    samplers[b.name] = with_[0] ?? null;
  }
  // Every uniform the program declares is one the draw binds.
  for (const u of text.matchAll(
    /^(?:layout\([^)]*\) )?uniform (?:\w+ )*?(\w+)(?: \{[^}]*\} (\w+))?;/gm,
  )) {
    const n = u[2] ?? u[1]!;
    if (!declared.has(n))
      return { none: `its GLSL declares a uniform "${n}" the draw does not bind` };
  }
  return { source: shipped, blocks, samplers, ...(data.length > 0 ? { data } : {}) };
}
