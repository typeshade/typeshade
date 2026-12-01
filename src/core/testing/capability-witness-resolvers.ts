import * as IR from '../ir/index.js';
import type { Capability, DeclarableCapability, ModuleDecl, ShaderType } from '../ir/index.js';
import { isKnownIntrinsic } from '../intrinsics.js';
import { requiredCaps } from '../passes/required-caps.js';
import { reflect } from '../reflect.js';
import { emitModule, wgslBackend } from '../backends/wgsl.js';
import { emitGlslModule, glslEs300Backend } from '../backends/glsl.js';
import { builtinProbe, fragProbe } from './capability-probes.js';

export type Witness =
  | { readonly kind: 'moduleShape'; readonly what: string; readonly build: () => ModuleDecl }
  /** A `ShaderType` constant on the public `core/ir` barrel (`f32T`, `u32T`, …) — the
   *  thing an author needs before a VALUE of the capability's type can exist. Resolves
   *  iff the export is there AND a real backend can spell it. */
  | { readonly kind: 'typeConstant'; readonly id: string }
  /** An intrinsic id that must exist in the real registry (`core/intrinsics.ts`). */
  | { readonly kind: 'intrinsic'; readonly id: string }
  /** A `@builtin(<id>)` an entry may read; resolves iff a real GLSL emit accepts it. */
  | { readonly kind: 'builtin'; readonly id: string }
  /** "Host-side only, nothing to author" — the capability changes what the DEVICE can
   *  do, not what the source may spell, so the WHOLE authoring surface is: declare it and
   *  the host learns of it. Resolves iff some backend carries the cap with NO directive
   *  (zero emitted bytes), `reflect().requiredFeatures` reports it, and the emit really is
   *  byte-identical to the enables-free one. A cap whose row carries a directive fails
   *  this by construction — which is what stops `hostOnly` becoming a rubber stamp. */
  | { readonly kind: 'hostOnly'; readonly cap: DeclarableCapability };

export const hostOnly = (cap: DeclarableCapability): Witness => ({ kind: 'hostOnly', cap });

export const describeWitness = (w: Witness): string => {
  switch (w.kind) {
    case 'moduleShape':
      return `module shape: ${w.what}`;
    case 'typeConstant':
      return `ShaderType constant \`${w.id}\` on core/ir`;
    case 'intrinsic':
      return `intrinsic \`${w.id}\` in the registry`;
    case 'builtin':
      return `@builtin(${w.id}) readable by an entry`;
    case 'hostOnly':
      return `host-side only (declare \`${w.cap}\` → reflect().requiredFeatures), nothing to author`;
  }
};

const resolveModuleShape = (cap: Capability, build: () => ModuleDecl): boolean =>
  requiredCaps(build()).includes(cap);

const resolveTypeConstant = (id: string): boolean => {
  const v = (IR as unknown as Record<string, unknown>)[id];
  if (v === undefined || typeof v !== 'object' || v === null || !('kind' in v)) return false;
  try {
    return wgslBackend.typeName(v as ShaderType).length > 0;
  } catch {
    return false;
  }
};

const resolveBuiltin = (id: string): boolean => {
  try {
    return emitGlslModule(builtinProbe(id), 'fragment').length > 0;
  } catch {
    return false;
  }
};

const resolveHostOnly = (cap: DeclarableCapability): boolean => {
  const zeroCost = [glslEs300Backend, wgslBackend].find(
    (be) => be.capProfile[cap] !== undefined && be.capProfile[cap]?.directive === undefined,
  );
  if (zeroCost === undefined) return false;
  const emitOn = (m: ModuleDecl): string =>
    zeroCost === wgslBackend ? emitModule(m) : emitGlslModule(m, 'fragment');
  try {
    if (!reflect(fragProbe([cap])).requiredFeatures.includes(cap)) return false;
    return emitOn(fragProbe([cap])) === emitOn(fragProbe());
  } catch {
    return false;
  }
};

export const resolve = (cap: Capability, w: Witness): boolean => {
  switch (w.kind) {
    case 'moduleShape':
      return resolveModuleShape(cap, w.build);
    case 'typeConstant':
      return resolveTypeConstant(w.id);
    case 'intrinsic':
      return isKnownIntrinsic(w.id);
    case 'builtin':
      return resolveBuiltin(w.id);
    case 'hostOnly':
      return resolveHostOnly(w.cap);
  }
};
