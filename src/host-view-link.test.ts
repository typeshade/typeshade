import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'bun:test';
import { typeshade } from './vite.js';

const BIN = resolve(import.meta.dirname, 'cli/bin.ts');
const base = mkdtempSync(join(tmpdir(), 'typeshade-view-link-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

const MODULE = `"use typeshade";
export function f(x: f32): f32 {
  return x * 2.;
}
`;

const linksAreAllowed = ((): boolean => {
  try {
    symlinkSync(join(base, 'nothing'), join(base, 'probe'), 'file');
    return true;
  } catch {
    return false;
  }
})();

const TEXT = 'the text of the linked file\n';
const VIEW = 'a.shade.typeshade.ts';

interface Project {
  readonly dir: string;
  readonly view: string;
  readonly target: string;
}

let projects = 0;
function project(target: string, text: string | undefined): Project {
  const dir = join(base, `p${projects++}`, 'app');
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'a.shade.ts'), MODULE);
  const full = join(dir, target);
  if (text !== undefined) writeFileSync(full, text);
  symlinkSync(target, join(dir, VIEW), 'file');
  return { dir, view: join(dir, VIEW), target: full };
}

const command = (dir: string, ...args: string[]) =>
  spawnSync('bun', [BIN, ...args], { cwd: dir, encoding: 'utf8' });

const refusal = (view: string): string =>
  `${view} is a symbolic link, and a host view is not written through one. Remove the link, then write the view again.`;

const cases: [string, string, string | undefined][] = [
  ['a file outside the project', '../outside.txt', TEXT],
  ['a file inside the project', 'src/inside.ts', TEXT],
  ['no file', '../missing.txt', undefined],
];

describe.runIf(linksAreAllowed)('a symbolic link at the path of a host view', () => {
  const holds = (p: Project, target: string, text: string | undefined): void => {
    expect(lstatSync(p.view).isSymbolicLink()).toBe(true);
    expect(readlinkSync(p.view).replace(/\\/g, '/')).toBe(target);
    if (text === undefined) expect(existsSync(p.target)).toBe(false);
    else expect(readFileSync(p.target, 'utf8')).toBe(text);
  };

  it.each(cases)('typeshade sync writes nothing through a link to %s', (_, target, text) => {
    const p = project(target, text);
    for (const args of [['sync'], ['sync', '--check']]) {
      const r = command(p.dir, ...args);
      expect(r.stderr).toBe(`typeshade: ${refusal(VIEW)}\n`);
      expect(r.stdout).toBe('');
      expect(r.status).toBe(1);
      holds(p, target, text);
    }
  });

  it.each(cases)('the Vite plugin writes nothing through a link to %s', async (_, target, text) => {
    const p = project(target, text);
    const file = join(p.dir, 'a.shade.ts');
    await expect(typeshade().transform(MODULE, file)).rejects.toThrow(
      refusal(p.view.replace(/\\/g, '/')),
    );
    holds(p, target, text);
  });

  it('both writers name a link to itself, and typeshade sync writes the views of the other modules', async () => {
    const p = project(VIEW, undefined);
    writeFileSync(join(p.dir, 'b.shade.ts'), MODULE);
    const r = command(p.dir, 'sync');
    expect(r.stderr).toBe(`typeshade: ${refusal(VIEW)}\n`);
    expect(r.stdout).toBe('wrote b.shade.typeshade.ts\n');
    expect(r.status).toBe(1);
    await expect(typeshade().transform(MODULE, join(p.dir, 'a.shade.ts'))).rejects.toThrow(
      refusal(p.view.replace(/\\/g, '/')),
    );
    expect(readlinkSync(p.view)).toBe(VIEW);
  });

  it.skipIf(process.platform === 'win32')(
    'both writers read a linked view only from a file',
    async () => {
      const p = project('/dev/zero', undefined);
      expect(command(p.dir, 'sync').stderr).toBe(`typeshade: ${refusal(VIEW)}\n`);
      await expect(typeshade().transform(MODULE, join(p.dir, 'a.shade.ts'))).rejects.toThrow(
        refusal(p.view),
      );
    },
  );

  it('typeshade sync writes the views of the other modules', () => {
    const p = project('../outside.txt', TEXT);
    writeFileSync(join(p.dir, 'b.shade.ts'), MODULE);
    const r = command(p.dir, 'sync');
    expect(r.stdout).toBe('wrote b.shade.typeshade.ts\n');
    expect(r.status).toBe(1);
    holds(p, '../outside.txt', TEXT);
  });

  it('both writers replace a view that is a file, and take a link to a view that is current', async () => {
    const p = project('src/view.ts', '');
    rmSync(p.view);
    writeFileSync(p.view, 'stale\n');
    expect(command(p.dir, 'sync').status).toBe(0);
    const current = readFileSync(p.view, 'utf8');
    expect(current).toContain('export declare function f(');
    writeFileSync(p.view, 'stale\n');
    await typeshade().transform(MODULE, join(p.dir, 'a.shade.ts'));
    expect(readFileSync(p.view, 'utf8')).toBe(current);

    writeFileSync(p.target, current);
    rmSync(p.view);
    symlinkSync('src/view.ts', p.view, 'file');
    expect(command(p.dir, 'sync').stdout).toBe('0 host views written, 1 up to date.\n');
    await typeshade().transform(MODULE, join(p.dir, 'a.shade.ts'));
    holds(p, 'src/view.ts', current);
  });
});
