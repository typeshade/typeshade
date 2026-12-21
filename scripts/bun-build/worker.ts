// The Bun half of `scripts/bun-build/client.ts`. It reads one JSON request on stdin, runs
// `Bun.build` and writes one JSON reply on stdout. Run it with `bun`, never under Node.
import { readFileSync } from 'node:fs';
import type { BuildReply, BuildRequest } from './types.js';

interface BunBuild {
  build(options: Record<string, unknown>): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { path: string; kind: string; text(): Promise<string> }[];
  }>;
}

async function main(): Promise<void> {
  const bun = (globalThis as { Bun?: BunBuild }).Bun;
  if (bun === undefined) throw new Error('scripts/bun-build/worker.ts runs under Bun only');
  const request = JSON.parse(readFileSync(0, 'utf8')) as BuildRequest;
  let rewrites = 0;
  const rewriters = request.rewrites ?? [];
  const plugins =
    rewriters.length === 0
      ? undefined
      : [
          {
            name: 'rewrite-sources',
            setup(build: {
              onLoad(
                filter: { filter: RegExp },
                callback: (args: { path: string }) => { contents: string; loader: 'ts' },
              ): void;
            }) {
              for (const rewrite of rewriters)
                build.onLoad({ filter: new RegExp(rewrite.filter) }, ({ path }) => {
                  const text = readFileSync(path, 'utf8');
                  if (!text.includes(rewrite.statement))
                    throw new Error(`rewrite target moved: ${rewrite.filter}`);
                  rewrites++;
                  return {
                    contents: text.replace(rewrite.statement, rewrite.replacement),
                    loader: 'ts',
                  };
                });
            },
          },
        ];
  const { rewrites: _rewrites, ...options } = request;
  const built = await bun.build(plugins === undefined ? options : { ...options, plugins });
  const reply: BuildReply = {
    success: built.success,
    logs: built.logs.map(String),
    rewrites,
    outputs: await Promise.all(
      built.outputs.map(async (o) => ({ path: o.path, kind: o.kind, text: await o.text() })),
    ),
  };
  process.stdout.write(JSON.stringify(reply));
}

await main();
