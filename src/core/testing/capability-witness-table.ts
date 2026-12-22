import { f32T, u32T, vec4fT, texture2dMsfT, arrayT, type Capability } from '../ir/index.js';
import { hostOnly, type Witness } from './capability-witness-resolvers.js';

export const WITNESSES: Readonly<Record<Capability, Witness>> = {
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

  atomicVec2uMinMax: {
    kind: 'moduleShape',
    what: 'a storage binding of atomic<vec2u>',
    build: () => ({
      consts: [],
      structs: [],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'keys',
          space: 'storage',
          access: 'read_write',
          type: arrayT({ kind: 'atomic', elem: 'vec2u' }),
        },
      ],
      funcs: [],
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

export const UNREACHABLE_ALLOWLIST: Readonly<Partial<Record<Capability, string>>> = {
  f16: 'no f16 value type — Scalar is f32|i32|u32|bool (ir/types.ts:9) — X-GIS #1681',
  multiview: 'directive-only — no gl_ViewID_OVR / num_views authoring surface — X-GIS #1681',
};
