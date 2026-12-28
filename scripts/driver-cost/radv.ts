import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Radv } from './tools.js';
import type { SpirvModule } from './spirv.js';
import type { Job, Outcome, Stage, Stats } from './types.js';

const run = promisify(execFile);

const STAGE_BITS: readonly (readonly [number, Stage])[] = [
  [1, 'vertex'],
  [16, 'fragment'],
  [32, 'compute'],
];

const VERTEX_FORMATS: Readonly<Record<string, number>> = {
  uint32: 98,
  sint32: 99,
  float32: 100,
  uint32x2: 101,
  sint32x2: 102,
  float32x2: 103,
  uint32x3: 104,
  sint32x3: 105,
  float32x3: 106,
  uint32x4: 107,
  sint32x4: 108,
  float32x4: 109,
};

const TARGET_FORMATS: Readonly<Record<string, number>> = {
  rgba8unorm: 37,
  rgba8uint: 41,
  rgba8sint: 42,
  r32float: 100,
};

function format(table: Readonly<Record<string, number>>, name: string): string {
  const value = table[name];
  if (value === undefined) throw new Error(`no VkFormat for ${name}`);
  return String(value);
}

export function parseStatistics(output: string): Partial<Record<Stage, Stats>> {
  const stats: Partial<Record<Stage, Stats>> = {};
  for (const line of output.split('\n').filter((l) => l.startsWith('{'))) {
    const values = JSON.parse(line) as Record<string, number>;
    const { stages, Instructions, SGPRs, VGPRs } = values;
    if (Instructions === undefined || SGPRs === undefined || VGPRs === undefined)
      throw new Error(`RADV gave no instruction or register count: ${line}`);
    for (const [bit, stage] of STAGE_BITS)
      if ((stages! & bit) !== 0)
        stats[stage] = {
          instructions: Instructions,
          sgprs: SGPRs,
          vgprs: VGPRs,
        };
  }
  return stats;
}

function layoutArgs(job: Job, modules: readonly SpirvModule[]): string[] {
  const args = modules.flatMap((m) =>
    m.bindings.flatMap((b) => ['b', String(b.set), String(b.binding), String(b.descriptor)]),
  );
  if (job.kind === 'compute') return args;
  for (const buffer of job.buffers)
    for (const a of buffer.attributes)
      args.push('a', String(a.shaderLocation), format(VERTEX_FORMATS, a.format));
  for (const target of job.targets) args.push('t', format(TARGET_FORMATS, target.format));
  return args;
}

export async function radvStatistics(
  radv: Radv,
  scratch: string,
  job: Job,
  modules: readonly SpirvModule[],
): Promise<Outcome> {
  const dir = mkdtempSync(join(scratch, 'job-'));
  try {
    const wanted: Stage[] = job.kind === 'compute' ? ['compute'] : ['vertex', 'fragment'];
    const ordered = wanted.map((stage) => {
      const found = modules.filter((m) => m.stage === stage);
      if (found.length !== 1)
        throw new Error(`Tint dumped ${String(found.length)} ${stage} modules`);
      return found[0]!;
    });
    const stageArgs: string[] = [];
    for (const module of ordered) {
      const text = join(dir, `${module.stage}.spvasm`);
      const binary = join(dir, `${module.stage}.spv`);
      writeFileSync(text, module.text);
      await run('spirv-as', ['--target-env', 'spv1.4', '-o', binary, text]);
      stageArgs.push(binary, module.entry);
    }
    const { stdout } = await run(
      radv.tool,
      [job.kind === 'compute' ? 'compute' : 'graphics', ...stageArgs, ...layoutArgs(job, ordered)],
      { env: radv.env, timeout: 120_000 },
    );
    return { stats: parseStatistics(stdout) };
  } catch (e) {
    return {
      error: `RADV: ${String(e instanceof Error ? e.message : e).slice(-300)}`,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
