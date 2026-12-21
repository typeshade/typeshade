// `Bun.build` for a script that runs under Node. The bundler is the one thing of Bun that a
// gate still needs: the bundle sizes of `scripts/bundle-budget.json` are measured with it. The
// request runs in `scripts/bun-build/worker.ts` under `bun`, and the bundles come back as text.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import type { BuildReply, BuildRequest } from './types.js';

export interface BuiltOutput {
  readonly path: string;
  readonly kind: string;
  text(): Promise<string>;
}

export interface Built {
  readonly success: boolean;
  readonly logs: string[];
  readonly rewrites: number;
  readonly outputs: BuiltOutput[];
}

const WORKER = join(import.meta.dirname, 'worker.ts');
const REPLY_LIMIT_BYTES = 1 << 30;

export async function bunBuild(request: BuildRequest): Promise<Built> {
  const run = spawnSync(process.platform === 'win32' ? 'bun.exe' : 'bun', [WORKER], {
    input: JSON.stringify(request),
    encoding: 'utf8',
    maxBuffer: REPLY_LIMIT_BYTES,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  if (run.error !== undefined) throw run.error;
  if (run.status !== 0) throw new Error(`the Bun bundler exited with status ${run.status}`);
  const reply = JSON.parse(run.stdout) as BuildReply;
  return {
    success: reply.success,
    logs: reply.logs,
    rewrites: reply.rewrites,
    outputs: reply.outputs.map((o) => ({ path: o.path, kind: o.kind, text: async () => o.text })),
  };
}
