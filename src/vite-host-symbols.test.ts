import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { typeshade } from './vite.js';

const EXAMPLE = `"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;

interface VsOut { pos: builtin<"position">; }

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
`;

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

async function built(command: 'build' | 'serve'): Promise<{ code: string; said: string[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-vite-host-'));
  dirs.push(dir);
  const file = join(dir, 'scene.shade.ts');
  writeFileSync(file, EXAMPLE);
  const plugin = typeshade();
  plugin.configResolved({ command });
  const said: string[] = [];
  const info = console.info;
  console.info = (...a: unknown[]) => void said.push(a.join(' '));
  try {
    const code = (await plugin.transform(EXAMPLE, file))!.code;
    await plugin.transform(EXAMPLE, `${file}?typeshade-gl`);
    return { code, said: said.map((line) => line.replace(`${dir}/`, '')) };
  } finally {
    console.info = info;
  }
}

describe('the Vite plugin on a module with a host symbol (D8)', () => {
  it.each(['build', 'serve'] as const)(
    'builds on %s and notes each symbol once',
    async (command) => {
      const { code, said } = await built(command);
      expect(code).toContain('"requires":[{"kind":"function","name":"hostProject"');
      expect(said).toEqual([
        'typeshade: scene.shade.ts:2:1 note: The host\'s shader text supplies the function "hostProject", so typeshade/runtime does not load this module.',
        'typeshade: scene.shade.ts:3:15 note: The host\'s shader text supplies the global "u_gain", so typeshade/runtime does not load this module.',
      ]);
    },
  );
});
