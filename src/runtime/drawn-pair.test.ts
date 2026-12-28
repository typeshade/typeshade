// Verifies: Rule 6.6

import { describe, expect, it } from 'bun:test';
import type { Pack } from '../core/manifest-types.js';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import { recordingRhi } from '../rhi/recording-rhi.js';
import { GlDrawing } from './gl-draw/drawing.js';
import { GlRenderPrograms } from './gl-draw/render-programs.js';
import { poolDevice } from './program/testing/pool-device.js';
import { ISSUE, LEGIT, sampled } from './program/testing/two-vertex-modules.js';
import { createDevice } from './device.js';

const manifestOf = (source: string): Pack => {
  const r = compile(source, { fileName: 'pair.shade.ts' });
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return packModule(r.module, { console: false });
};

const NAME_SENTENCE =
  'GLSL ES 3.00 links a varying by name, so the two sides of a slot carry one name.';

const SAMPLED = sampled('["perspective", "centroid"]', '');

const SAMPLING_REFUSAL =
  'TypeError: The render pipeline of "fs" (pair.shade.ts:5): @location(0) leaves "va" with ' +
  '@interpolate(perspective, centroid) and enters "fs" with @interpolate(perspective, center); ' +
  'an interstage slot is interpolated one way on both sides. ' +
  'Write one interpolation on both, or draw another pair.';

const thrownBy = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return String(e);
  }
  return 'no refusal';
};

async function webgpu(source: string) {
  const fake = poolDevice();
  let created = 0;
  const device = fake.device as unknown as Record<string, () => Promise<object>>;
  device.createRenderPipelineAsync = async () => ((created += 1), {});
  const rt = await createDevice({ device: fake.device });
  return { program: rt.load(manifestOf(source)), created: () => created };
}

function webgl2(source: string) {
  const rec = recordingRhi();
  return {
    rec,
    programs: new GlRenderPrograms(new GlDrawing(rec.rhi), manifestOf(source)),
  };
}

describe('the pair that a host draws, on the WebGPU tier', () => {
  it('rejects render() with the reason and creates no pipeline for a pair that links by another name', async () => {
    const { program, created } = await webgpu(LEGIT);
    await expect(program.render({ vertex: 'va', fragment: 'fb' })).rejects.toThrow(NAME_SENTENCE);
    await expect(program.render({ vertex: 'vb', fragment: 'fa' })).rejects.toThrow(NAME_SENTENCE);
    expect(created()).toBe(0);
  });

  it('rejects render() for a fragment input that the vertex entry does not produce', async () => {
    const { program } = await webgpu(ISSUE);
    await expect(program.render({ vertex: 'vb', fragment: 'fs' })).rejects.toThrow(
      '"fs" reads @location(0), which "vb" does not produce.',
    );
  });

  it('rejects render() and creates no pipeline for a pair sampled two ways', async () => {
    const { program, created } = await webgpu(SAMPLED);
    await expect(program.render({ vertex: 'va', fragment: 'fs' }).catch(String)).resolves.toBe(
      SAMPLING_REFUSAL,
    );
    expect(created()).toBe(0);
  });

  it('creates the pipeline of each matching pair', async () => {
    const { program, created } = await webgpu(LEGIT);
    await program.render({ vertex: 'va', fragment: 'fa' });
    await program.render({ vertex: 'vb', fragment: 'fb' });
    expect(created()).toBe(2);
  });
});

describe('the pair that a host draws, on the WebGL2 tier', () => {
  it('throws from render() with the reason and builds no program for a pair that links by another name', () => {
    const { rec, programs } = webgl2(LEGIT);
    expect(() => programs.render({ vertex: 'va', fragment: 'fb' })).toThrow(NAME_SENTENCE);
    expect(() => programs.render({ vertex: 'vb', fragment: 'fa' })).toThrow(NAME_SENTENCE);
    expect(rec.pipelines).toBe(0);
  });

  it('throws from render() for a fragment input that the vertex entry does not produce', () => {
    const { programs } = webgl2(ISSUE);
    expect(() => programs.render({ vertex: 'vb', fragment: 'fs' })).toThrow(
      '"fs" reads @location(0), which "vb" does not produce.',
    );
  });

  it('throws from render() and builds no program for a pair sampled two ways', () => {
    const { rec, programs } = webgl2(SAMPLED);
    expect(thrownBy(() => programs.render({ vertex: 'va', fragment: 'fs' }))).toBe(
      SAMPLING_REFUSAL,
    );
    expect(rec.pipelines).toBe(0);
  });

  it('builds the program of each matching pair', async () => {
    const { rec, programs } = webgl2(LEGIT);
    await programs.render({ vertex: 'va', fragment: 'fa' });
    await programs.render({ vertex: 'vb', fragment: 'fb' });
    expect(rec.pipelines).toBe(2);
  });
});
