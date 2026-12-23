// Verifies: Rule 11.7, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { hostFace } from '../host-face.js';
import { bothHalves } from '../../../testing/both-halves.js';
import { cpuOnlyExports, checkedTiers, holdsCpuTier } from './tiers.js';

const SOURCE = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = xs[i] * 2.; }
}
export function helper(x: f32): f32 { return x * 3.; }
@fragment export function paint(): vec4 { return vec4(1., 0., 0., 1.); }
`;

const CPU_ONLY = `"use typeshade";
export function gathered(xs: array<u32>, s: Set<u32>) {
  for (let i: u32 = 0; i < xs.length; i++) { s.add(xs[i]); }
  for (let i: u32 = 0; i < xs.length; i++) { s.add(i); }
}
export function helper(x: f32): f32 { return x * 3.; }
`;

const GPU_ONLY = ['webgpu', 'webgl2'] as const;

describe('the tiers of a build (change 0195)', () => {
  it('keeps the whole list a host names, in order', () => {
    expect(checkedTiers(['webgpu', 'webgl2'])).toEqual(['webgpu', 'webgl2']);
    expect(checkedTiers(['webgpu', 'webgl2', 'cpu'])).toEqual(['webgpu', 'webgl2', 'cpu']);
    expect(checkedTiers(['webgpu', 'webgl2', 'cpu', 'wasm'])).toHaveLength(4);
    expect(holdsCpuTier(undefined)).toBe(true);
    expect(holdsCpuTier(['webgpu', 'webgl2', 'cpu'])).toBe(true);
    expect(holdsCpuTier(GPU_ONLY)).toBe(false);
  });

  it.each([
    [['webgpu'], "tiers must keep 'webgl2'"],
    [['webgl2'], "tiers must keep 'webgpu'"],
    [['cpu'], "tiers must keep 'webgpu'"],
    [['webgl2', 'cpu'], "tiers must keep 'webgpu'"],
    [['webgpu', 'cpu'], "tiers must keep 'webgl2'"],
    [['webgpu', 'webgl2', 'wasm'], "names 'wasm' without 'cpu'"],
    [['webgl2', 'webgpu'], 'in the order'],
    [['webgpu', 'webgl2', 'webgl2'], 'names a tier twice'],
    [['webgpu', 'webgl2', 'gpu'], '"gpu" is not a tier'],
    [[], 'non-empty list'],
    ['webgpu', 'non-empty list'],
  ])('refuses %j: %s', (list, text) => {
    expect(() => checkedTiers(list)).toThrow(text);
  });
});

describe('the face of a module in a build with no CPU tier (change 0195)', () => {
  const whole = hostFace(SOURCE, { fileName: '/x/a.shade.ts' });
  const gpu = hostFace(SOURCE, { fileName: '/x/a.shade.ts', tiers: GPU_ONLY });

  it('writes the host form and leaves out the body of each kernel and entry', () => {
    expect(whole.code).toContain('"scale": function');
    expect(whole.code).toContain('"paint": function');
    expect(gpu.code).not.toContain('"scale": function');
    expect(gpu.code).not.toContain('"paint": function');
    expect(gpu.code).toContain('"helper": function');
    expect(gpu.code).toContain('"scale__range0": function');
  });

  it('runs the host form on a runtime that holds no libm builtin', () => {
    expect(whole.code).toContain('createCodegenRuntime');
    expect(gpu.code).toContain('createHostRuntime');
    expect(gpu.code).not.toContain('createCodegenRuntime');
  });

  it('keeps the full runtime when the host form calls a builtin that reads libm', () => {
    const sine = hostFace(`"use typeshade";\nexport function s(x: f32): f32 { return sin(x); }\n`, {
      fileName: '/x/s.shade.ts',
      tiers: GPU_ONLY,
    });
    expect(sine.code).toContain('createCodegenRuntime');
  });

  it('writes the same view, so typeshade sync and the plugin agree', () => {
    expect(gpu.view).toBe(whole.view);
    expect(gpu.exports).toEqual(whole.exports);
  });

  it('writes the same face when the list holds the CPU tier', () => {
    const listed = hostFace(SOURCE, {
      fileName: '/x/a.shade.ts',
      tiers: ['webgpu', 'webgl2', 'cpu'],
    });
    expect(listed.code).toBe(whole.code);
  });
});

describe('a kernel that only the CPU tier can run, in a build with no CPU tier', () => {
  const whole = hostFace(CPU_ONLY, { fileName: '/x/c.shade.ts' });
  const gpu = hostFace(CPU_ONLY, { fileName: '/x/c.shade.ts', tiers: GPU_ONLY });

  it('is named with the reason that runs it on the CPU', () => {
    const named = cpuOnlyExports(gpu.exports ?? []);
    expect([...named.keys()]).toEqual(['gathered']);
    expect(named.get('gathered')).toMatch(/^it runs on the CPU, loops 1 and 2 both add to the Set/);
  });

  it('is written as an export that refuses its call, and the view is the same', () => {
    expect(whole.code).toContain('callKernel');
    expect(gpu.code).toContain('notCallable("gathered"');
    expect(gpu.code).not.toContain('callKernel');
    expect(gpu.view).toBe(whole.view);
  });

  it('is a program both halves take: only the build refuses the call', () => {
    const halves = bothHalves(CPU_ONLY, { fileName: '/x/c.shade.ts' });
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
  });
});
