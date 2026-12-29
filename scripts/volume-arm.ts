// The compile gate's volume leg (change 0226): a compute entry writes a 3D storage texture whose
// three sides differ, through the program runtime on WebGPU and on WebGL2, and through the pass
// program on WebGL2. Through the runtime, a second entry and a draw read the volume and sample it
// linearly between two slices.
// Every format and access that the language accepts also gets a pipeline and a bind group at the
// view dimension 3d.
//
// WHY IT CANNOT BE VACUOUSLY GREEN (AGENTS.md#gate-discipline):
//   1. The wanted texels are computed here from the seed, not read from a tier.
//   2. The dispatch is larger than the volume, and the loads reach past every side.
//   3. The two slices beside the sample differ, and a texel one slice away is refused.
//
// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).

import { fileURLToPath } from 'node:url';
import { compile } from '../src/compiler/ts/compile.js';
import { packModule } from '../src/compiler/ts/pack.js';
import { ALL_STORAGE_TEXTURE_FORMATS } from '../src/core/ir/types/storage-texture.js';
import { createTypeshadeLanguageService } from '../src/language-service/index.js';
import { bunBuild } from './bun-build/client.js';
import {
  DRAW,
  DRAWN,
  FILL,
  PROBE,
  PROBE_AT,
  SIZE,
  type VolumeInput,
  type VolumePair,
  type VolumeReport,
  type VolumeTier,
} from './volume-cases.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [W, H, D] = SIZE;

function packed(name: string, source: string): VolumeInput['fill'] {
  const fileName = `volume-case/${name}.shade.ts`;
  const compiled = compile(source, { fileName });
  const service = createTypeshadeLanguageService();
  service.openDocument(fileName, source);
  const said = [...compiled.diagnostics, ...service.getDiagnostics(fileName)];
  if (said.length > 0)
    throw new Error(
      `the volume case ${name} is not clean: ${said.map((d) => d.message).join('; ')}`,
    );
  return packModule(compiled.module);
}

function pairs(): VolumePair[] {
  const found: VolumePair[] = [];
  for (const format of ALL_STORAGE_TEXTURE_FORMATS)
    for (const access of ['write', 'read', 'read_write'] as const) {
      const texel = /uint$/.test(format)
        ? 'vec4u(0)'
        : /sint$/.test(format)
          ? 'vec4i(0)'
          : 'vec4(0.)';
      const loads = access !== 'write';
      const out = loads ? 'declare const out: storage<array<f32>, "read_write">;\n' : '';
      const body = loads
        ? 'out[0] = f32(textureLoad(t, vec3u(0)).x);'
        : `textureStore(t, vec3u(0), ${texel});`;
      const source = `"use typeshade";
declare const t: texture_storage_3d<"${format}", "${access}">;
${out}@compute([1]) export function main(): void {
  ${body}
}
`;
      const result = compile(source);
      if (result.diagnostics.some((d) => d.category === 'error')) continue;
      found.push({ name: `${format} ${access}`, format, wgsl: result.wgsl!, loads });
    }
  return found;
}

export function volumeInput(): VolumeInput {
  return {
    fill: packed('fill', FILL),
    probe: packed('probe', PROBE),
    draw: packed('draw', DRAW),
    pairs: pairs(),
  };
}

export async function volumeBundle(): Promise<string> {
  const built = await bunBuild({
    entrypoints: [`${ROOT}scripts/volume-page.ts`],
    target: 'browser',
    format: 'esm',
  });
  if (!built.success)
    throw new Error(`the volume page did not build: ${built.logs.map(String).join('\n')}`);
  return built.outputs[0]!.text;
}

const clamped = (n: number, side: number): number => Math.min(n + 1, side - 1);

function wanted(): { written: number[]; sizes: number[] } {
  const written: number[] = [];
  const sizes: number[] = [];
  for (let z = 0; z < D; z++)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const seed = clamped(x, W) + 8 * clamped(y, H) + 64 * clamped(z, D);
        for (let k = 0; k < 4; k++) written.push(seed + k);
        sizes.push(W, H, D, 1);
      }
  return { written, sizes };
}

function differs(got: readonly number[], want: readonly number[]): string | undefined {
  if (got.length !== want.length) return `${String(got.length)} values, not ${String(want.length)}`;
  const at = want.findIndex((v, i) => got[i] !== v);
  if (at < 0) return undefined;
  const texel = Math.floor(at / 4);
  return `texel (${String(texel % W)}, ${String(Math.floor(texel / W) % H)}, ${String(Math.floor(texel / (W * H)))}) channel ${String(at % 4)} is ${String(got[at])}, not ${String(want[at])}`;
}

export function tierFaults(tier: VolumeTier): string[] {
  const want = wanted();
  const faults = [...tier.errors];
  for (const name of ['written', 'sizes'] as const) {
    const said = differs(tier[name], want[name]);
    if (said !== undefined) faults.push(`${name}: ${said}`);
  }
  const [x, y, z] = PROBE_AT;
  const slice = (at: number): number[] => {
    const start = ((at * H + y) * W + x) * 4;
    return want.written.slice(start, start + 4);
  };
  const [below, above] = [slice(z), slice(z + 1)];
  const between = below.map((v, k) => (v + above[k]!) / 2);
  if (below[0] === above[0]) faults.push('the two slices beside the sample are equal');
  const sampledOff = (at: readonly number[]): boolean =>
    at.length !== 4 || at.some((v, k) => Math.abs(v - between[k]!) > 0.5);
  if (tier.sampled !== undefined && sampledOff(tier.sampled))
    faults.push(`the sample between slices is ${tier.sampled.join(' ')}, not ${between.join(' ')}`);
  if (tier.first !== undefined) {
    const said = differs(tier.first, want.written.slice(0, W * H * 4));
    if (said !== undefined) faults.push(`read() of the first slice: ${said}`);
  }
  if (tier.drawn !== undefined) {
    const [width, height] = DRAWN;
    const said = differs(tier.drawn.slice(0, want.written.length), want.written);
    if (said !== undefined) faults.push(`drawn: ${said}`);
    const row = tier.drawn.slice((height - 1) * width * 4);
    for (let i = 0; i < width; i++)
      if (sampledOff(row.slice(i * 4, i * 4 + 4))) {
        faults.push(
          `the draw's sample between slices is ${row.join(' ')}, not ${between.join(' ')}`,
        );
        break;
      }
  }
  if (tier.hosted !== undefined) {
    const said = differs(tier.hosted, tier.drawn ?? []);
    if (said !== undefined) faults.push(`a host TEXTURE_3D texture: ${said}`);
  }
  if (tier.misused?.some((v, i) => i % 4 !== 3 && v !== 0) === true)
    faults.push('a TEXTURE_2D texture in the 3D slot draws the volume of an earlier draw');
  return faults;
}

export function volumeVerdicts(report: VolumeReport): number {
  let failures = 0;
  const say = (ok: boolean, what: string, faults: readonly string[]): void => {
    if (!ok) failures += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  volume  ${what}`);
    for (const f of faults) console.log(`        ${f}`);
  };
  const tiers = [
    ['webgpu', 'typeshade/runtime on webgpu'],
    ['webgl2', 'the pass program on webgl2'],
    ['webgl2Runtime', 'typeshade/runtime on webgl2'],
  ] as const;
  for (const [tier, how] of tiers) {
    const faults = tierFaults(report[tier]);
    say(faults.length === 0, `a compute entry writes a 5 by 3 by 4 volume through ${how}`, faults);
  }
  for (const pair of report.pairs) {
    if (pair.skipped !== undefined) console.log(`—     volume  ${pair.name} (${pair.skipped})`);
    else if (pair.error !== undefined) say(false, pair.name, [pair.error]);
  }
  const wrote = report.pairs.filter((p) => p.name.endsWith(' write')).length;
  if (wrote !== ALL_STORAGE_TEXTURE_FORMATS.length)
    say(false, 'every format has a write pair', [`${String(wrote)} of them do`]);
  const shifted = { ...report.webgpu, written: [...report.webgpu.written.slice(4), 0, 0, 0, 0] };
  if (tierFaults(shifted).length === 0)
    say(false, 'the instrument', ['the comparison takes a volume shifted by one texel']);
  console.log(
    `volume: 3 runs and ${String(report.pairs.length)} format and access pairs at dimension 3d · failures: ${String(failures)}`,
  );
  return failures;
}
