import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const SCRIPT = `import { compile, reflect, packJson, type Reflection } from 'typeshade/compiler';

const result = compile(
  '"use typeshade";\\nexport const twice = (x: number): number => x * 2;\\n',
  { fileName: 'twice.shade.ts' },
);
const reflection: Reflection = reflect(result.module);
console.log(JSON.stringify({ diagnostics: result.diagnostics.length, bindGroups: reflection.bindGroups.length }));
void packJson;
`;

const TSCONFIG = {
  compilerOptions: {
    target: 'es2022',
    lib: ['ESNext'],
    module: 'esnext',
    moduleResolution: 'bundler',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    types: ['node'],
    rootDir: 'src',
  },
  include: ['src/**/*.ts'],
};

export function compilerEntry(options: {
  readonly work: string;
  readonly tarball: string;
  readonly typescript: string;
}): number {
  const { work, tarball, typescript } = options;
  const app = join(work, 'compiler-entry');
  mkdirSync(join(app, 'src'), { recursive: true });
  const run = (cmd: string, args: readonly string[]): { ok: boolean; out: string } => {
    const r = spawnSync(cmd, args, { cwd: app, encoding: 'utf8' });
    return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
  };
  writeFileSync(
    join(app, 'package.json'),
    JSON.stringify({ name: 'compiler-entry', version: '1.0.0', private: true, type: 'module' }),
  );
  writeFileSync(join(app, 'tsconfig.json'), JSON.stringify(TSCONFIG));
  writeFileSync(join(app, 'src', 'main.ts'), SCRIPT);
  const install = run('npm', [
    'install',
    '--silent',
    '--no-audit',
    '--no-fund',
    tarball,
    typescript,
    '@types/node',
  ]);
  if (!install.ok) throw new Error(`npm install failed in compiler-entry:\n${install.out}`);
  const failures: string[] = [];
  const check = (ok: boolean, what: string): void => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} compiler entry: ${what}`);
    if (!ok) failures.push(what);
  };
  const tsc = run('npx', ['--no-install', 'tsc', '-p', 'tsconfig.json', '--pretty', 'false']);
  check(tsc.ok, `typeshade/compiler type-checks with no DOM lib (${tsc.out.trim()})`);
  const emit = run('npx', [
    '--no-install',
    'tsc',
    '-p',
    'tsconfig.json',
    '--noEmit',
    'false',
    '--outDir',
    'out',
  ]);
  check(emit.ok, `the script compiles to JavaScript (${emit.out.trim()})`);
  const ran = run('node', ['out/main.js']);
  check(
    ran.ok && /"diagnostics":0/.test(ran.out),
    `compile() and reflect() run from typeshade/compiler (${ran.out.trim()})`,
  );
  return failures.length === 0 ? 0 : 1;
}
