import { spellingsOf } from '../spelling-plan.js';
import { isModuleOwnedStructUniform } from '../spelling-uniform-blocks.js';
import type { FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { texturePairs } from '../passes/texture-pairs.js';
import { holdsAtomicVec2u } from '../passes/required-caps.js';
import { FRAGMENT_ISSUE } from '../passes/atomic-fallback/names.js';
import type { EmitOptions } from '../emit.js';
import type { DrawBinding } from '../host-entry.js';
import { GL_FIRST_INSTANCE } from '../gl-host-uniforms.js';
import { ownGlsl, type GlslSources } from './glsl-entries.js';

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
  const storage = bindings.find(
    (b) => b.space === 'storage' && !(dataTextures?.has(b.name) ?? false),
  );
  const decl = m.bindings.find((b) => b.name === storage?.name);
  if (decl !== undefined && stage === 'fragment' && holdsAtomicVec2u(m, decl.type))
    return {
      none: `an atomic<vec2u> store in the fragment entry "${f.name}" is not supported yet on the WebGL2 tier: the fragment stage has no request log (issue #${FRAGMENT_ISSUE})`,
    };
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
  const glslPlan = spellingsOf(m).glsl;
  const glslBindings = glslPlan.bindings;
  const gl = (n: string): string => glslBindings.get(n) ?? n;
  const decls = new Map(m.bindings.map((d) => [d.name, d] as const));
  const declared = new Set<string>();
  const declaredBlocks = new Set<string>();
  const sampled = (name: string): boolean =>
    new RegExp(`uniform (?:\\w+ )*[iu]?sampler(?:2D(?:Array)?(?:Shadow)?|3D) ${name};`).test(text);
  for (const b of bindings) {
    if (b.space === 'uniform') {
      const g = gl(b.name);
      const decl = decls.get(b.name);
      const planned =
        decl !== undefined && isModuleOwnedStructUniform(decl)
          ? glslPlan.uniformBlocks.get(b.name)
          : undefined;
      if (planned !== undefined) {
        if (new RegExp(`uniform ${planned.block} \\{`).test(text)) {
          blocks[b.name] = planned.block;
          declared.add(g);
          declaredBlocks.add(planned.block);
          continue;
        }
        if (!new RegExp(`\\b${g}\\b`).test(text)) continue;
        return { none: `its GLSL declares no uniform block for "${b.name}"` };
      }
      const u = new RegExp(`uniform (\\w+) \\{[^}]*\\} ${g};`).exec(text);
      if (u === null) {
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
      if (!has && ('guard' in b || (texturesMayDrop && !new RegExp(`\\b${g}\\b`).test(text))))
        continue;
      if (!has) return { none: `its GLSL declares no sampler2D for "${b.name}"` };
      declared.add(gl(b.name));
    }
  }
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
  for (const u of text.matchAll(
    /^(?:layout\([^)]*\) )?uniform (?:\w+ )*?(\w+)(?: \{[^}]*\} (\w+))?;/gm,
  )) {
    const n = u[2] ?? u[1]!;
    if (!declared.has(n) && n !== GL_FIRST_INSTANCE)
      return { none: `its GLSL declares a uniform "${n}" the draw does not bind` };
  }
  for (const u of text.matchAll(/^layout\([^)]*\) uniform (\w+) \{[^}]*\};/gm))
    if (!declaredBlocks.has(u[1]!)) {
      const owner = [...glslPlan.uniformBlocks.values()].find((p) => p.block === u[1]);
      return {
        none: `its GLSL declares a uniform "${owner?.member ?? u[1]!}" the draw does not bind`,
      };
    }
  return { source: shipped, blocks, samplers, ...(data.length > 0 ? { data } : {}) };
}
