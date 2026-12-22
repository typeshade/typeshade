import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

export const OLDER_TYPESCRIPT = 'typescript@6.0.3';

export function olderTypescriptHost(options: {
  readonly repo: string;
  readonly work: string;
  readonly tarball: string;
  readonly vite: string;
  readonly typescript: string;
}): number {
  const { repo, work, tarball, vite, typescript } = options;
  const app = join(work, 'older-typescript');
  const fixture = join(repo, 'journeys', '_host-import');
  mkdirSync(join(app, 'src'), { recursive: true });
  for (const file of [
    'src/plain.ts',
    'src/terrain.shade.ts',
    'src/shape.shade.ts',
    'vite.plain.config.ts',
  ])
    cpSync(join(fixture, file), join(app, file));
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({
      name: 'older-typescript',
      version: '1.0.0',
      private: true,
      type: 'module',
    }),
  );
  const run = (cmd: string, args: readonly string[]): { ok: boolean; out: string } => {
    const r = spawnSync(cmd, args, { cwd: app, encoding: 'utf8' });
    return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
  };
  const install = run('npm', [
    'install',
    '--silent',
    '--no-audit',
    '--no-fund',
    tarball,
    vite,
    OLDER_TYPESCRIPT,
  ]);
  if (!install.ok) throw new Error(`npm install failed in older-typescript:\n${install.out}`);
  const failures: string[] = [];
  const check = (ok: boolean, what: string): void => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} older TypeScript host: ${what}`);
    if (!ok) failures.push(what);
  };
  const versionAt = (path: string): string =>
    (
      JSON.parse(readFileSync(join(app, path, 'package.json'), 'utf8')) as {
        version: string;
      }
    ).version;
  const root = versionAt('node_modules/typescript');
  check(root === OLDER_TYPESCRIPT.slice('typescript@'.length), `the root TypeScript is ${root}`);
  const nested = versionAt('node_modules/typeshade/node_modules/typescript');
  check(
    `typescript@${nested}` === typescript,
    `the compiler keeps its own TypeScript ${nested} beside the root's`,
  );
  const build = run('npx', [
    '--no-install',
    'vite',
    'build',
    '--config',
    'vite.plain.config.ts',
    '--logLevel',
    'warn',
  ]);
  check(build.ok, `typeshade/vite builds from the bundled vite.config.ts (${build.out.trim()})`);
  check(
    existsSync(join(app, 'src', 'terrain.shade.typeshade.ts')),
    'the plugin wrote the host view of the shader module',
  );
  return failures.length === 0 ? 0 : 1;
}
