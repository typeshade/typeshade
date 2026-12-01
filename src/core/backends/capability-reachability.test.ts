// Verifies: Rule 4.7, Rule 9.3, Rule 10.4, Rule 10.5 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'vitest';
import * as IR from '../ir/index.js';
import {
  module,
  fn,
  vec4,
  f32T,
  u32T,
  vec4fT,
  texture2dMsfT,
  arrayT,
  type Capability,
  type DeclarableCapability,
  type ModuleDecl,
  type ShaderType,
} from '../ir/index.js';
import { isKnownIntrinsic } from '../intrinsics.js';
import { requiredCaps } from '../passes/required-caps.js';
import { reflect } from '../reflect.js';
import { emitModule, wgslBackend } from './wgsl.js';
import { emitGlslModule, glslEs300Backend } from './glsl.js';
import { compile } from '../../compiler/ts/compile.js';
import { ALL_CAPABILITIES } from '../ir/nodes.js';

const fragProbe = (enables?: readonly DeclarableCapability[]): ModuleDecl =>
  module({
    enables,
    funcs: [
      fn('fs_probe', {}, () => vec4(1, 0, 0, 1), { stage: 'fragment', retAttr: '@location(0)' }),
    ],
  });

const builtinProbe = (id: string): ModuleDecl => {
  const base = fragProbe();
  return {
    ...base,
    funcs: base.funcs.map((f) => ({
      ...f,
      params: [{ name: 'probe', type: u32T, builtin: id, attr: `@builtin(${id})` }],
    })),
  };
};

type Witness =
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

const hostOnly = (cap: DeclarableCapability): Witness => ({ kind: 'hostOnly', cap });

const describeWitness = (w: Witness): string => {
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

const resolve = (cap: Capability, w: Witness): boolean => {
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

const WITNESSES: Readonly<Record<Capability, Witness>> = {
  storageBuffer: {
    kind: 'moduleShape',
    what: "a binding with space 'storage'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'data',
          space: 'storage',
          access: 'read',
          type: arrayT(f32T),
        },
      ],
      funcs: [],
    }),
  },
  compute: {
    kind: 'moduleShape',
    what: "a func with stage 'compute'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'cs_probe',
          stage: 'compute',
          workgroupSize: 64,
          params: [],
          ret: { kind: 'void' },
          body: [],
        },
      ],
    }),
  },
  msaaTextureLoad: {
    kind: 'moduleShape',
    what: "a texture binding with dim '2d-ms'",
    build: () => ({
      consts: [],
      structs: [],
      // Why: `AddressSpace` is uniform|storage, so a texture binding rides the uniform space;
      // the resource kind lives in `type`, which is what requiredCaps reads.
      bindings: [{ group: 0, binding: 0, name: 'src', space: 'uniform', type: texture2dMsfT }],
      funcs: [],
    }),
  },
  storageTexture: {
    kind: 'moduleShape',
    what: "a binding whose type kind is 'storage-texture'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'dst',
          space: 'uniform',
          type: { kind: 'storage-texture', dim: '2d', format: 'rgba8unorm', access: 'write' },
        },
      ],
      funcs: [],
    }),
  },

  bgra8unormStorage: {
    kind: 'moduleShape',
    what: "a storage-texture binding whose format is 'bgra8unorm'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'dst',
          space: 'uniform',
          type: { kind: 'storage-texture', dim: '2d', format: 'bgra8unorm', access: 'write' },
        },
      ],
      funcs: [],
    }),
  },

  texture1d: {
    kind: 'moduleShape',
    what: "a texture binding with dim '1d'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'ramp',
          space: 'uniform',
          type: { kind: 'texture', dim: '1d', elem: 'f32' },
        },
      ],
      funcs: [],
    }),
  },
  textureCubeArray: {
    kind: 'moduleShape',
    what: "a texture binding with dim 'cube-array'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'envs',
          space: 'uniform',
          type: { kind: 'texture', dim: 'cube-array', elem: 'f32' },
        },
      ],
      funcs: [],
    }),
  },
  textureGather: {
    kind: 'moduleShape',
    what: 'a call to textureGather in a function body',
    build: () => ({
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'atlas',
          space: 'uniform',
          type: { kind: 'texture', dim: '2d', elem: 'f32' },
        },
        { group: 0, binding: 1, name: 'smp', space: 'uniform', type: { kind: 'sampler' } },
      ],
      funcs: [
        {
          name: 'gather_probe',
          params: [],
          ret: { kind: 'vec', n: 4, elem: 'f32' },
          body: [
            {
              s: 'return',
              expr: {
                op: 'call',
                type: { kind: 'vec', n: 4, elem: 'f32' },
                fn: 'textureGather',
                args: [
                  { op: 'lit', type: { kind: 'scalar', scalar: 'i32' }, value: 0 },
                  {
                    op: 'varref',
                    type: { kind: 'texture', dim: '2d', elem: 'f32' },
                    name: 'atlas',
                  },
                  { op: 'varref', type: { kind: 'sampler' }, name: 'smp' },
                  { op: 'lit', type: { kind: 'vec', n: 2, elem: 'f32' }, value: 0 },
                ],
              },
            },
          ],
        },
      ],
    }),
  },

  packed4x8Dot: {
    kind: 'moduleShape',
    what: 'a call to dot4U8Packed in a function body',
    build: () => ({
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'packed_probe',
          params: [],
          ret: { kind: 'scalar', scalar: 'u32' },
          body: [
            {
              s: 'return',
              expr: {
                op: 'call',
                type: { kind: 'scalar', scalar: 'u32' },
                fn: 'dot4U8Packed',
                args: [
                  { op: 'lit', type: { kind: 'scalar', scalar: 'u32' }, value: 0x01010101 },
                  { op: 'lit', type: { kind: 'scalar', scalar: 'u32' }, value: 0x01010101 },
                ],
              },
            },
          ],
        },
      ],
    }),
  },

  floatRenderTarget: hostOnly('floatRenderTarget'),
  float32Blend: hostOnly('float32Blend'),
  float32Filterable: hostOnly('float32Filterable'),

  f16: { kind: 'typeConstant', id: 'f16T' },
  subgroups: {
    kind: 'moduleShape',
    what: "an entry parameter with builtin 'subgroup_invocation_id'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'fs_probe',
          stage: 'fragment',
          params: [
            {
              name: 'sid',
              type: u32T,
              attr: '@builtin(subgroup_invocation_id)',
              builtin: 'subgroup_invocation_id',
            },
          ],
          ret: vec4fT,
          body: [],
        },
      ],
    }),
  },
  clipDistances: {
    kind: 'moduleShape',
    what: "a struct field with builtin 'clip_distances'",
    build: () => ({
      consts: [],
      structs: [
        {
          name: 'VsOut',
          fields: [
            { name: 'pos', type: vec4fT, attr: '@builtin(position)', builtin: 'position' },
            {
              name: 'cd',
              type: arrayT(f32T, 4),
              attr: '@builtin(clip_distances)',
              builtin: 'clip_distances',
            },
          ],
        },
      ],
      bindings: [],
      funcs: [],
    }),
  },
  primitiveIndex: {
    kind: 'moduleShape',
    what: "an entry parameter with builtin 'primitive_index'",
    build: () => ({
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'fs_probe',
          stage: 'fragment',
          params: [
            {
              name: 'pi',
              type: u32T,
              attr: '@builtin(primitive_index)',
              builtin: 'primitive_index',
            },
          ],
          ret: vec4fT,
          body: [],
        },
      ],
    }),
  },
  dualSourceBlending: {
    kind: 'moduleShape',
    what: 'a struct field with blendSrc set',
    build: () => ({
      consts: [],
      structs: [
        {
          name: 'Out',
          fields: [
            {
              name: 'a',
              type: vec4fT,
              attr: '@location(0) @blend_src(0)',
              location: 0,
              blendSrc: 0,
            },
            {
              name: 'b',
              type: vec4fT,
              attr: '@location(0) @blend_src(1)',
              location: 0,
              blendSrc: 1,
            },
          ],
        },
      ],
      bindings: [],
      funcs: [],
    }),
  },
  multiview: { kind: 'builtin', id: 'view_index' },
};

const UNREACHABLE_ALLOWLIST: Readonly<Partial<Record<Capability, string>>> = {
  f16: 'no f16 value type — Scalar is f32|i32|u32|bool (ir/types.ts:9) — X-GIS #1681',
  multiview: 'directive-only — no gl_ViewID_OVR / num_views authoring surface — X-GIS #1681',
};

describe('capability reachability (X-GIS #1681 A3)', () => {
  it('resolver sanity — every witness kind distinguishes a real surface from a missing one', () => {
    const probes: ReadonlyArray<readonly [string, Capability, Witness, boolean]> = [
      [
        'moduleShape +',
        'storageBuffer',
        {
          kind: 'moduleShape',
          what: "a module carrying a binding with space 'storage'",
          build: () => ({
            consts: [],
            structs: [],
            bindings: [
              {
                group: 0,
                binding: 0,
                name: 'probe_data',
                space: 'storage',
                access: 'read',
                type: arrayT(f32T),
              },
            ],
            funcs: [],
          }),
        },
        true,
      ],
      [
        'moduleShape -',
        'storageBuffer',
        {
          kind: 'moduleShape',
          what: 'a module with no storage binding',
          build: () => fragProbe(),
        },
        false,
      ],
      ['typeConstant +', 'f16', { kind: 'typeConstant', id: 'f32T' }, true],
      ['typeConstant -', 'f16', { kind: 'typeConstant', id: 'f128T' }, false],
      ['intrinsic +', 'subgroups', { kind: 'intrinsic', id: 'sin' }, true],
      ['intrinsic -', 'subgroups', { kind: 'intrinsic', id: 'notAnIntrinsic' }, false],
      ['builtin +', 'multiview', { kind: 'builtin', id: 'front_facing' }, true],
      ['builtin -', 'multiview', { kind: 'builtin', id: 'not_a_builtin' }, false],
      ['hostOnly +', 'floatRenderTarget', hostOnly('floatRenderTarget'), true],
      ['hostOnly -', 'f16', hostOnly('f16'), false],
    ];
    expect(
      probes
        .filter(([, cap, w, want]) => resolve(cap, w) !== want)
        .map(([label]) => label)
        .sort(),
      'The witness RESOLVER is broken — it no longer distinguishes a present authoring ' +
        'surface from an absent one, so both ratchet arms below are vacuous. Fix the ' +
        'resolver (or the probe, if the surface it names legitimately moved) before ' +
        'trusting anything else in this file.',
    ).toEqual([]);
  });

  it('every witnessed capability is one a backend actually profiles', () => {
    const profiled = new Set<string>([
      ...Object.keys(glslEs300Backend.capProfile),
      ...Object.keys(wgslBackend.capProfile),
    ]);
    expect(
      Object.keys(WITNESSES)
        .filter((c) => !profiled.has(c))
        .sort(),
      'Capability with a witness here but NO row in either backend capProfile — the ' +
        'cap is unsupported everywhere and the witness is pointing at nothing. Delete ' +
        'the capability, or give some backend a row.',
    ).toEqual([]);
  });

  it('every capability outside the allowlist has a witness that RESOLVES', () => {
    const unreachable = (Object.keys(WITNESSES) as Capability[])
      .filter((c) => UNREACHABLE_ALLOWLIST[c] === undefined)
      .filter((c) => !resolve(c, WITNESSES[c]))
      .map((c) => `${c} (witness: ${describeWitness(WITNESSES[c])})`)
      .sort();
    expect(
      unreachable,
      'Capability an author can DECLARE but cannot USE — its witness does not resolve ' +
        'against the real surface. That is not a harmless no-op: on WebGPU an `enable`d ' +
        'feature is a device requirement, so a module that enables it and uses nothing ' +
        'can fail pipeline creation on a device that lacks it. Build the authoring ' +
        'surface the witness names instead; if the capability is genuinely principled ' +
        'without one, add it to UNREACHABLE_ALLOWLIST here, in this commit, with a ' +
        'rationale and an issue number.',
    ).toEqual([]);
  });

  it('an allowlisted capability that BECAME reachable must lose its entry', () => {
    const stale = (Object.keys(UNREACHABLE_ALLOWLIST) as Capability[])
      .filter((c) => resolve(c, WITNESSES[c]))
      .sort();
    expect(
      stale,
      'Allowlisted capability is now REACHABLE — its witness resolves. Delete the ' +
        'UNREACHABLE_ALLOWLIST entry in the SAME commit that made it reachable; this ' +
        'ratchet shrinks in both directions, so a stale exemption is a failure, not slack.',
    ).toEqual([]);
  });

  it('emits the probe module on both backends', () => {
    expect(emitModule(fragProbe())).toContain('@fragment');
    expect(emitGlslModule(fragProbe(), 'fragment')).toContain('void main');
  });

  it('gives every allowlisted capability a directive on some backend row', () => {
    const directiveFree = (Object.keys(UNREACHABLE_ALLOWLIST) as Capability[])
      .filter(
        (cap) =>
          ![glslEs300Backend, wgslBackend].some(
            (be) => be.capProfile[cap]?.directive !== undefined,
          ),
      )
      .sort();
    expect(directiveFree).toEqual([]);
  });

  it('every allowlist entry states a reason and cites an issue', () => {
    expect(
      Object.entries(UNREACHABLE_ALLOWLIST)
        .filter(([, reason]) => reason === undefined || !/#\d+/.test(reason))
        .map(([cap]) => cap)
        .sort(),
      'UNREACHABLE_ALLOWLIST entry with no issue number — an exemption nobody can trace ' +
        'is an exemption nobody will remove.',
    ).toEqual([]);
  });
});

const SOURCE_WITNESSES: Readonly<Partial<Record<Capability, string>>> = {
  subgroups: `"use typeshade";
declare const src: storage<array<u32>>;
declare const out: storage<array<u32>, "read_write">;
@compute([64]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = subgroupAdd(src[gid.x]);
}
`,
  clipDistances: `"use typeshade";
interface Clip {
  pos: builtin<"position">;
  cd: builtin<"clip_distances", array<f32, 4>>;
}
@vertex export function vs(i: builtin<"vertex_index">): Clip {
  return { pos: vec4(0., 0., 0., 1.), cd: array<f32, 4>(1., 1., 1., 1.) };
}
`,
  primitiveIndex: `"use typeshade";
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V, pi: builtin<"primitive_index">): vec4 {
  return vec4(f32(pi), 0., 0., 1.);
}
`,
  dualSourceBlending: `"use typeshade";
interface Dual {
  a: location<0, vec4, { blend_src: 0 }>;
  b: location<0, vec4, { blend_src: 1 }>;
}
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): Dual {
  const c = vec4(v.uv, 0., 1.);
  return { a: c, b: c };
}
`,
  packed4x8Dot: `"use typeshade";
interface U {
  a: u32;
  b: u32;
}
declare const u: uniform<U>;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  const d = dot4U8Packed(u.a, u.b);
  return vec4(f32(d), 0., 0., 1.);
}
`,
  bgra8unormStorage: `"use typeshade";
declare const dst: texture_storage_2d<"bgra8unorm", "write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.));
}
`,
  storageBuffer: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = 1.;
}
`,
  compute: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = 1.;
}
`,
  msaaTextureLoad: `"use typeshade";
declare const ms: texture_multisampled_2d<f32>;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureLoad(ms, vec2i(0, 0), 0);
}
`,
  storageTexture: `"use typeshade";
declare const dst: texture_storage_2d<"rgba8unorm", "write">;
@compute([64, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  textureStore(dst, vec2i(0, 0), vec4(1., 0., 0., 1.));
}
`,
  texture1d: `"use typeshade";
declare const ramp: texture_1d<f32>;
declare const smp: sampler;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureSampleLevel(ramp, smp, v.uv.x, 0.);
}
`,
  textureCubeArray: `"use typeshade";
declare const envs: texture_cube_array<f32>;
declare const smp: sampler;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureSampleLevel(envs, smp, vec3(0., 0., 1.), 0, 0.);
}
`,
  textureGather: `"use typeshade";
declare const atlas: texture_2d<f32>;
declare const smp: sampler;
interface V {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@fragment export function fs(v: V): vec4 {
  return textureGather(0, atlas, smp, v.uv);
}
`,
};

const NO_SOURCE_WITNESS: Readonly<
  Partial<Record<Capability, { readonly reason: string; readonly probe?: string }>>
> = {
  f16: {
    reason:
      'no f16 value type — `Scalar` is f32|i32|u32|bool (ir/types.ts); deferred by docs/roadmap.md, After 1.0, row "`f16` and the `h` vectors", and filed as #153',
    probe: `"use typeshade";
export function f(): f32 {
  const a: f16 = 1.;
  return f32(a);
}
`,
  },
  multiview: {
    reason:
      'directive-only — `@builtin("view_index")` has no spelling and `layout(num_views = N) in;` none at all; the builtin half rides #146',
    probe: `"use typeshade";
class Clip {
  @builtin("position") pos: vec4;
}
@vertex
export function vs(@builtin("view_index") vi: u32): Clip {
  return { pos: vec4(f32(vi), 0., 0., 1.) };
}
`,
  },
  floatRenderTarget: {
    reason: 'host-only: a device feature about the render-target FORMAT, which no module implies',
  },
  float32Blend: {
    reason: 'host-only: a device feature about BLENDING an f32 target, which no module implies',
  },
  float32Filterable: {
    reason: 'host-only: a device feature about FILTERING an f32 texture, which no module implies',
  },
};

describe('every capability has a "use typeshade" source witness (S3)', () => {
  it('claims every capability exactly once, as reachable from source or as not', () => {
    const unclaimed = ALL_CAPABILITIES.filter(
      (cap) => !(cap in SOURCE_WITNESSES) && !(cap in NO_SOURCE_WITNESS),
    );
    expect(unclaimed).toEqual([]);
    const both = ALL_CAPABILITIES.filter(
      (cap) => cap in SOURCE_WITNESSES && cap in NO_SOURCE_WITNESS,
    );
    expect(both).toEqual([]);
  });

  it('compiles every source witness clean, and reflect().requiredFeatures names the capability', () => {
    const wrong: string[] = [];
    for (const [cap, src] of Object.entries(SOURCE_WITNESSES)) {
      const result = compile(src);
      const errors = result.diagnostics.filter((d) => d.category === 'error');
      if (errors.length > 0) {
        wrong.push(`${cap}: ${errors[0]?.message ?? ''}`);
        continue;
      }
      if (result.module === undefined) {
        wrong.push(`${cap}: compiled with no module`);
        continue;
      }
      const features = reflect(result.module).requiredFeatures;
      if (!features.includes(cap as Capability)) {
        wrong.push(`${cap}: requiredFeatures is ${JSON.stringify(features)}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('loses the NO_SOURCE_WITNESS entry of a capability an author can now reach', () => {
    const reachable: string[] = [];
    for (const [cap, entry] of Object.entries(NO_SOURCE_WITNESS)) {
      if (entry.probe === undefined) continue;
      const result = compile(entry.probe);
      const errors = result.diagnostics.filter((d) => d.category === 'error');
      if (errors.length === 0) reachable.push(cap);
    }
    expect(
      reachable,
      'This capability now compiles from source — move it to SOURCE_WITNESSES in the same ' +
        'commit, so the host learns it needs the device feature.',
    ).toEqual([]);
  });

  it('gives a host-only witness a NO_SOURCE_WITNESS entry with no probe', () => {
    const wrong = (Object.keys(WITNESSES) as Capability[])
      .filter((cap) => WITNESSES[cap].kind === 'hostOnly')
      .filter((cap) => {
        const entry = NO_SOURCE_WITNESS[cap];
        return entry === undefined || entry.probe !== undefined;
      })
      .sort();
    expect(wrong).toEqual([]);
  });

  it('states a reason that cites an issue, a roadmap row or the host-only rule', () => {
    const vague = Object.entries(NO_SOURCE_WITNESS)
      .filter(([, entry]) => !/#\d+|roadmap|host-only/.test(entry.reason))
      .map(([cap]) => cap);
    expect(vague).toEqual([]);
  });
});
