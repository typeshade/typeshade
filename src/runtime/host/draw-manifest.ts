import { CONSOLE_SLOT_NAMES } from '../../core/console-slot-names.js';
import { isBuffer, type GeneratedCpu } from '../../core/host-entry.js';
import {
  PACK_SCHEMA,
  packLayout,
  type Pack,
  type PackBinding,
  type PackConsole,
  type PackEntry,
} from '../../core/manifest-types.js';
import { VERSION } from '../../core/version.js';
import type { Tier } from '../../core/tiers.js';
import {
  CPU_PROGRAM,
  type CpuCode,
  type CpuIoField,
  type CpuProgram,
} from '../../rhi/cpu-program.js';
import { slotOf, packBindingOf } from '../../core/host-pack-binding.js';
import type { FragmentEntry } from '../../core/fragment-entry.js';
import { ERROR_SLOT, errorSlot } from './error-slot.js';

export const VERTEX = 'typeshade_fullscreen_vertex';

const FULLSCREEN_WGSL = `@vertex fn ${VERTEX}(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FULLSCREEN_GLSL = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fullscreenCpu = (i: number): readonly number[] => [
  ((i << 1) & 2) * 2 - 1,
  (i & 2) * 2 - 1,
  0,
  1,
];

type DrawTier = Tier;

function drawCpuProgram(e: FragmentEntry, cpu: GeneratedCpu): CpuProgram {
  const colour: CpuIoField = { name: e.out ?? 'colour', location: 0, width: 4 };
  const code = cpu as unknown as CpuCode;
  return {
    code: { F: { ...code.F, [VERTEX]: fullscreenCpu } as CpuCode['F'], $: code.$ },
    entries: {
      [VERTEX]: {
        fn: VERTEX,
        stage: 'vertex',
        params: [{ kind: 'field', field: { name: 'i', builtin: 'vertex_index' } }],
        out: { kind: 'field', field: { name: 'position', builtin: 'position', width: 4 } },
      },
      [e.entryPoint ?? e.fn]: {
        fn: e.fn,
        stage: 'fragment',
        params: e.params.map((builtin) => ({
          kind: 'field' as const,
          field: { name: builtin, builtin },
        })),
        out:
          e.out === null ? { kind: 'field', field: colour } : { kind: 'struct', fields: [colour] },
      },
    },
    bindings: e.bindings.filter(isBuffer).map((b) => ({
      name: b.name,
      group: b.group,
      binding: b.binding,
      layout: packLayout(b.layout),
      kind: b.space,
    })),
    workgroupZero: {},
  };
}

const drawManifests = new WeakMap<FragmentEntry, Map<DrawTier, Pack>>();

export function drawManifestOf(e: FragmentEntry, cpu: GeneratedCpu, tier: DrawTier): Pack {
  let byTier = drawManifests.get(e);
  if (byTier === undefined) drawManifests.set(e, (byTier = new Map()));
  const hit = byTier.get(tier);
  if (hit !== undefined) return hit;
  // Why: the CPU backend binds buffers only, and an entry it draws reaches no texture (Rule 8.24).
  const reached = e.bindings
    .filter((b) => tier !== 'cpu' || isBuffer(b))
    .map((b) => packBindingOf(b, b.glsl));
  const raised = tier === 'webgpu' ? e.errors : undefined;
  const bindings = raised === undefined ? reached : [...reached, errorSlot(raised, 'fragment')];
  const entry: PackEntry = {
    name: e.name,
    emitted: e.entryPoint ?? e.fn,
    stage: 'fragment',
    outputs: [{ name: e.out ?? 'colour', type: 'vec4<f32>', location: 0 }],
    bindings: bindings.map((b) => ({ name: b.name, writes: b.name === ERROR_SLOT })),
  };
  const vertex: PackEntry = { name: VERTEX, emitted: VERTEX, stage: 'vertex', bindings: [] };
  const wgsl = `${e.wgsl}\n${FULLSCREEN_WGSL}\n`;
  let console: PackConsole | undefined;
  if (tier === 'webgpu' && e.log !== undefined) {
    const slot: PackBinding = {
      ...CONSOLE_SLOT_NAMES,
      space: 'storage',
      group: e.log.group,
      binding: e.log.binding,
      access: 'read_write',
      type: 'array<u32>',
      stages: ['fragment'],
      resource: { resourceKind: 'storage-buffer' },
      injected: true,
    };
    console = { wgsl, log: e.log, bindings: [...bindings, slot] };
  }
  let gl: Pack['gl'];
  if (tier === 'webgl2' && e.gl !== undefined) {
    const blocks: Record<string, string> = {};
    const samplers: Record<string, string | null> = {};
    const data: string[] = [];
    for (const b of e.bindings)
      if (b.space === 'uniform') blocks[slotOf(b)] = e.gl.blocks[b.name] ?? b.name;
      else if (b.space === 'storage') data.push(slotOf(b));
      else if (b.space === 'texture') {
        const sampler = e.gl.samplers[b.name] ?? null;
        const paired = e.bindings.find((x) => x.name === sampler);
        samplers[slotOf(b)] = paired === undefined ? sampler : slotOf(paired);
      }
    gl = {
      vertices: { [VERTEX]: { vertex: FULLSCREEN_GLSL, blocks: {}, samplers: {} } },
      draws: {
        [e.name]: { fragment: e.gl.frag, blocks, samplers, ...(data.length > 0 ? { data } : {}) },
      },
    };
  }
  const m: Pack = {
    schema: PACK_SCHEMA,
    compiler: VERSION,
    wgsl,
    bindings,
    entries: [vertex, entry],
    structs: [],
    overrides: [],
    features: [],
    ...(console !== undefined ? { console } : {}),
    ...(gl !== undefined ? { gl } : {}),
  };
  if (tier === 'cpu') (m as { [CPU_PROGRAM]?: CpuProgram })[CPU_PROGRAM] = drawCpuProgram(e, cpu);
  byTier.set(tier, m);
  return m;
}
