import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { shader } from '../../testing/results-cli.js';

const BIN = fileURLToPath(new URL('../bin.ts', import.meta.url));

describe('typeshade results --format json (change 0229)', () => {
  it('writes the same bytes from two processes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-results-'));
    try {
      writeFileSync(
        join(dir, 'a.shade.ts'),
        shader(`declare const k: uniform<vec3>;
declare const out: storage<array<vec2>, "read_write">;
declare const t: texture_2d<f32>;
function f(x: f32, i: u32): vec3 {
  out[i % 8] = vec2(x, -x);
  return k * sin(x) + textureLoad(t, vec2i(i32(i), 0), 0).rgb;
}
@compute([8]) export function main(id: builtin<"global_invocation_id">) { out[id.x % 8] = vec2(f32(id.x)); }
`),
      );
      const write = () =>
        spawnSync(process.execPath, [BIN, 'results', '--format', 'json', 'a.shade.ts'], {
          cwd: dir,
          encoding: 'utf8',
        });
      const [first, second] = [write(), write()];
      expect(first.status).toBe(0);
      expect(first.stdout.length).toBeGreaterThan(1000);
      expect(second.stdout).toBe(first.stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
