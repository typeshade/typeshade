import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const INSTALLED = process.env.TYPESHADE_PRETTIER_PROJECT;

const INPUT = `"use typeshade"
@fragment export function fs(@location(0) uv:vec2):vec4{return vec4(uv,0.,1.)}
`;
const OUTPUT = `"use typeshade";
@fragment
export function fs(@location(0) uv: vec2): vec4 {
  return vec4(uv, 0, 1);
}
`;

function packedProject(): string {
  const project = mkdtempSync(join(tmpdir(), 'typeshade-prettier-'));
  execFileSync('bun', ['build.ts'], { cwd: PACKAGE, stdio: 'pipe' });
  const packed = execFileSync('npm', ['pack', '--json', '--pack-destination', project], {
    cwd: PACKAGE,
    encoding: 'utf8',
  });
  const [{ filename }] = JSON.parse(packed) as [{ filename: string }];
  const plugin = join(project, 'node_modules', '@typeshade', 'prettier-plugin');
  mkdirSync(plugin, { recursive: true });
  execFileSync('tar', ['-xzf', join(project, filename), '--strip-components=1', '-C', plugin]);
  for (const name of ['prettier', 'typescript']) {
    symlinkSync(join(ROOT, 'node_modules', name), join(project, 'node_modules', name), 'dir');
  }
  return project;
}

describe('the packed plugin, in a project that installed it', () => {
  let project: string;

  const prettier = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [join(project, 'node_modules', 'prettier', 'bin', 'prettier.cjs'), ...args],
      { cwd: project, encoding: 'utf8' },
    );

  beforeAll(() => {
    project = INSTALLED ?? packedProject();
    writeFileSync(
      join(project, '.prettierrc'),
      JSON.stringify({ plugins: ['@typeshade/prettier-plugin'] }),
    );
  });

  afterAll(() => {
    if (INSTALLED === undefined) rmSync(project, { recursive: true, force: true });
  });

  it('formats a decorated shader that the .prettierrc of the README selects', () => {
    writeFileSync(join(project, 'water.shade.ts'), INPUT);
    const written = prettier('--write', 'water.shade.ts');
    expect([written.status, written.stderr]).toEqual([0, '']);
    expect(readFileSync(join(project, 'water.shade.ts'), 'utf8')).toBe(OUTPUT);
    expect(prettier('--check', 'water.shade.ts').status).toBe(0);
  });

  it('reports the syntax error of a shader', () => {
    writeFileSync(join(project, 'broken.shade.ts'), '"use typeshade";\n@fragment\nfunction (\n');
    const refused = prettier('--check', 'broken.shade.ts');
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('SyntaxError');
  });
});
