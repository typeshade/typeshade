// The table of `run-calls.ts` covers every example whose `host.ts` exports `run`, and nothing else.
// A page imports the table instead of copying the calls of the two harnesses, so an example added
// without an entry must fail here, before a site calls its `run` with the wrong arguments.

import { describe, it, expect } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUN_CALLS, argsOf, type RunCanvas } from './run-calls.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const GROUPS = ['hosts', 'path', 'gallery'];
const EXPORTS_RUN = /^export\s+(?:async\s+)?function\s+run\b|^export\s+const\s+run\b/m;

function idsWithRun(): string[] {
  const ids: string[] = [];
  for (const group of GROUPS) {
    const root = join(HERE, group);
    if (!existsSync(root)) continue;
    for (const d of readdirSync(root, { withFileTypes: true })) {
      const host = join(root, d.name, 'host.ts');
      if (d.isDirectory() && existsSync(host) && EXPORTS_RUN.test(readFileSync(host, 'utf8')))
        ids.push(d.name);
    }
  }
  return ids.sort();
}

const canvas = { width: 16, height: 16 } as unknown as RunCanvas;

describe('RUN_CALLS: the arguments each example calls run() with', () => {
  it('has an entry for every example directory whose host.ts exports run', () => {
    const missing = idsWithRun().filter((id) => RUN_CALLS[id] === undefined);
    expect(missing).toEqual([]);
  });

  it('has no entry that names an example without a host.ts that exports run', () => {
    const known = new Set(idsWithRun());
    expect(Object.keys(RUN_CALLS).filter((id) => !known.has(id))).toEqual([]);
  });

  it('gives each drawing example the canvas first, and no example a canvas as a count', () => {
    for (const id of idsWithRun()) {
      const args = argsOf<(...a: unknown[]) => unknown>(id, canvas);
      const canvases = args.filter((a) => a === canvas);
      expect(canvases.length, id).toBeLessThanOrEqual(1);
      if (canvases.length === 1) expect(args[0], id).toBe(canvas);
    }
  });

  it('names an unknown example in the error of argsOf', () => {
    expect(() => argsOf('no-such-example', canvas)).toThrow(/no-such-example/);
  });
});
