import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli, USAGE, type CliHost } from './run.js';
import { agentSection } from './agent-instructions.js';
import { hostViewPath } from '../compiler/ts/host-face.js';
import { SHADE_DTS } from '../language-service/ambient.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PACKAGE = JSON.stringify({ name: 'app', type: 'module', devDependencies: { vite: '^7' } });
const MD = '.md';
const LF = agentSection('\n');
const CRLF = agentSection('\r\n');
const OLD = [
  '<!-- typeshade:begin (an earlier text) -->',
  'old advice',
  '<!-- typeshade:end -->',
].join('\n');

function app(extra: Record<string, string> = {}, root = '/repo/app', home?: string) {
  const files: Record<string, string> = { [`${root}/package.json`]: PACKAGE };
  for (const [name, text] of Object.entries(extra))
    files[name.startsWith('/') ? name : `${root}/${name}`] = text;
  const out: string[] = [];
  const err: string[] = [];
  const writes: string[] = [];
  const host: CliHost = {
    cwd: root,
    home,
    readFile: (p) => files[p],
    writeFile: (p, text) => {
      files[p] = text;
      writes.push(p);
    },
    isSymbolicLink: () => false,
    realPath: (p) => p,
    kind: (p) =>
      Object.hasOwn(files, p)
        ? 'file'
        : Object.keys(files).some((f) => f.startsWith(`${p === '/' ? '' : p}/`))
          ? 'directory'
          : undefined,
    list: () => [],
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
  };
  const run = (...args: string[]) => {
    out.length = err.length = writes.length = 0;
    return runCli(['init', ...args], host, { version: 'test' });
  };
  return {
    files,
    writes,
    run,
    agents: () => files[`${root}/AGENTS.md`],
    out: () => out.join(''),
    err: () => err.join(''),
    hint: () => out.filter((line) => line.includes('does not import')),
  };
}

describe('the agent section of typeshade init (0205)', () => {
  it('names each command as npx typeshade, between its markers', () => {
    expect(LF.startsWith('<!-- typeshade:begin (written by `npx typeshade init`;')).toBe(true);
    expect(LF.endsWith('\n<!-- typeshade:end -->')).toBe(true);
    expect(LF).not.toContain('tshc');
  });

  it.each([
    ['absent', undefined, `${LF}\n`],
    ['empty', '', `${LF}\n`],
    ['a byte order mark alone', '\uFEFF', `\uFEFF${LF}\n`],
    ['no final newline', '# Mine', `# Mine\n\n${LF}\n`],
    ['a final newline', '# Mine\n', `# Mine\n\n${LF}\n`],
    ['a final blank line', '# Mine\n\n', `# Mine\n\n${LF}\n`],
    ['CRLF', '# Mine\r\ntwo\r\n', `# Mine\r\ntwo\r\n\r\n${CRLF}\r\n`],
    ['CRLF with no final newline', '# Mine\r\ntwo', `# Mine\r\ntwo\r\n\r\n${CRLF}\r\n`],
    ['a byte order mark and CRLF', '\uFEFF# Mine\r\n', `\uFEFF# Mine\r\n\r\n${CRLF}\r\n`],
    [
      'an old section',
      `# Mine\n\n${OLD}\n\n## After  \ntail`,
      `# Mine\n\n${LF}\n\n## After  \ntail`,
    ],
    [
      'an old section with CRLF and a byte order mark',
      `\uFEFF${OLD.replaceAll('\n', '\r\n')}\r\nafter`,
      `\uFEFF${CRLF}\r\nafter`,
    ],
  ])('keeps each byte outside the section: %s', (_, before, after) => {
    const a = app(before === undefined ? {} : { 'AGENTS.md': before });
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe(after);
    expect(a.out()).toContain('wrote AGENTS.md\n');
    expect(a.run()).toBe(0);
    expect(a.writes).toEqual([]);
    expect(a.out()).toBe('TypeShade setup is up to date.\n');
  });

  it.each([
    ['a begin marker alone', '<!-- typeshade:begin -->\n', 'one TypeShade marker'],
    ['an end marker alone', '<!-- typeshade:end -->\n', 'one TypeShade marker'],
    ['markers in the wrong order', '<!-- typeshade:end -->\n<!-- typeshade:begin -->\n', 'order'],
    ['two sections', `${OLD}\n${OLD}\n`, 'two TypeShade sections'],
    ['U+FFFD', 'caf\uFFFD\n', 'not UTF-8'],
    ['NUL', '#\0 \0', 'not UTF-8'],
  ])('writes no file when AGENTS.md has %s', (_, text, reason) => {
    for (const args of [[], ['--agents']]) {
      const a = app({ 'AGENTS.md': text });
      const before = { ...a.files };
      expect(a.run(...args)).toBe(2);
      expect(a.err()).toStartWith('typeshade init: AGENTS.md: ');
      expect(a.err()).toContain(reason);
      expect(a.writes).toEqual([]);
      expect(a.files).toEqual(before);
    }
  });

  it('does not read AGENTS.md with --no-agents', () => {
    const a = app({ 'AGENTS.md': '<!-- typeshade:end -->\n' });
    expect(a.run('--no-agents')).toBe(0);
    expect(a.agents()).toBe('<!-- typeshade:end -->\n');
  });

  it('adds no section to a set-up project until --agents asks for it', () => {
    for (const first of [['--no-agents'], []]) {
      const a = app({ 'AGENTS.md': '# Mine\n' });
      expect(a.run(...first)).toBe(0);
      a.files[`/repo/app/AGENTS${MD}`] = '# Mine\n';
      expect(a.run()).toBe(0);
      expect(a.writes).toEqual([]);
      expect(a.agents()).toBe('# Mine\n');
      expect(a.run('--agents')).toBe(0);
      expect(a.writes).toEqual([`/repo/app/AGENTS${MD}`]);
      expect(a.agents()).toBe(`# Mine\n\n${LF}\n`);
      expect(a.run('--agents')).toBe(0);
      expect(a.writes).toEqual([]);
    }
  });

  it('renews a section on a later run, and --no-agents leaves it', () => {
    const a = app();
    expect(a.run()).toBe(0);
    a.files[`/repo/app/AGENTS${MD}`] = `${OLD}\n`;
    expect(a.run('--no-agents')).toBe(0);
    expect(a.writes).toEqual([]);
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe(`${LF}\n`);
  });

  it('refuses the two options together, and either one on another command', () => {
    for (const args of [
      ['--agents', '--no-agents'],
      ['--no-agents', '--agents'],
    ]) {
      const a = app();
      expect(a.run(...args)).toBe(2);
      expect(a.err()).toContain('--agents and --no-agents cannot be used together.');
      expect(a.writes).toEqual([]);
    }
    for (const option of ['--agents', '--no-agents']) {
      const err: string[] = [];
      const host = { cwd: '/p', stderr: (text: string) => void err.push(text) } as CliHost;
      expect(runCli(['check', option], host, { version: 'test' })).toBe(2);
      expect(err.join('')).toBe('typeshade: --agents and --no-agents belong to typeshade init.\n');
    }
  });
});

describe('the CLAUDE.md hint of typeshade init (0205)', () => {
  const places = ['/repo/app', '/repo'].flatMap((dir) =>
    ['CLAUDE.md', `.claude/CLAUDE${MD}`, `CLAUDE.local${MD}`].map((name) => `${dir}/${name}`),
  );
  const spec = (file: string): string => {
    if (file.startsWith('/repo/app/.claude/')) return `../AGENTS${MD}`;
    if (file.startsWith('/repo/app/')) return 'AGENTS.md';
    return file.startsWith('/repo/.claude/') ? `../app/AGENTS${MD}` : `app/AGENTS${MD}`;
  };

  it.each(places)('names %s and the import to add, and does not edit it', (file) => {
    const a = app({ [file]: '# Rules\n', '/repo/.git/HEAD': '' });
    expect(a.run()).toBe(0);
    const shown = file.replace('/repo/app/', '');
    expect(a.hint()).toEqual([
      `${shown} does not import AGENTS.md, so Claude Code does not read AGENTS.md by default. Add the line @${spec(file)} to ${shown}.\n`,
    ]);
    expect(a.files[file]).toBe('# Rules\n');
    a.files[file] = `# Rules\n\n@${spec(file)}\n`;
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it.each(places)('takes %s with the whole text of a link for an import', (file) => {
    const a = app({ [file]: spec(file), '/repo/.git/HEAD': '' });
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it.each([
    ['a fenced block', '```md\n@AGENTS.md\n```\n'],
    ['a longer fence', '````\n```\n@AGENTS.md\n````\n'],
    ['a code span', 'Write `@AGENTS.md` here.\n'],
    ['a code span over two lines', 'Write `the\n@AGENTS.md` here.\n'],
    ['another path', `@docs/AGENTS${MD}\n`],
    ['a longer word', 'mail@AGENTS.md\n'],
  ])('does not take %s for an import', (_, text) => {
    const a = app({ 'CLAUDE.md': text });
    expect(a.run()).toBe(0);
    expect(a.hint()).toHaveLength(1);
  });

  it('follows an import of an import, and one import in any file is enough', () => {
    const a = app({
      'CLAUDE.md': `See @docs/rules${MD}\n`,
      [`docs/rules${MD}`]: `@../AGENTS${MD}\n`,
      [`/repo/CLAUDE${MD}`]: '# Root\n',
    });
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it('keeps an import after a backtick that no span closes', () => {
    const a = app({ 'CLAUDE.md': 'a ` mark\n\n@AGENTS.md\n\nb ` mark\n' });
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it('takes the import of a parent file with no .git above', () => {
    const a = app({ [`/repo/CLAUDE${MD}`]: `@packages/app/AGENTS${MD}\n` }, '/repo/packages/app');
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it('names a file of the root of the file system with its own relative path', () => {
    const a = app({ '/CLAUDE.md': '' });
    expect(a.run()).toBe(0);
    expect(a.hint()[0]).toContain(`Add the line @repo/app/AGENTS${MD} to /CLAUDE.md.`);
  });

  it('writes a space of a path as Claude Code reads it', () => {
    const a = app({ [`/repo/CLAUDE${MD}`]: '' }, '/repo/my app');
    expect(a.run()).toBe(0);
    expect(a.hint()[0]).toContain(`Add the line @my\\ app/AGENTS${MD} to /repo/CLAUDE${MD}.`);
    a.files[`/repo/CLAUDE${MD}`] = `@my\\ app/AGENTS${MD}\n`;
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it('stops at the directory with .git, and does not read the file of the user', () => {
    const above = app({ '/CLAUDE.md': '', '/repo/.git': 'gitdir: x' });
    expect(above.run()).toBe(0);
    expect(above.hint()).toEqual([]);
    const user = app({ [`/home/u/.claude/CLAUDE${MD}`]: '' }, '/home/u/app', '/home/u');
    expect(user.run()).toBe(0);
    expect(user.hint()).toEqual([]);
  });

  it('gives no hint where the project has no section', () => {
    const a = app({ 'CLAUDE.md': '' });
    expect(a.run('--no-agents')).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it('does not write a link to CLAUDE.md that Git checked out as text', () => {
    const a = app({ 'AGENTS.md': 'CLAUDE.md', 'CLAUDE.md': '# Mine\n' });
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe('CLAUDE.md');
    expect(a.out()).toContain(
      'AGENTS.md is a link to CLAUDE.md, which typeshade init does not edit.',
    );
    expect(a.out()).not.toContain('wrote AGENTS.md');
  });
});

describe('typeshade init on the real file system (0205)', () => {
  function project(run: (dir: string, init: (...args: string[]) => string) => void): void {
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-agents-'));
    try {
      mkdirSync(join(dir, '.git'));
      writeFileSync(join(dir, 'package.json'), PACKAGE);
      run(dir, (...args) => {
        const result = spawnSync('bun', [join(REPO, 'src/cli/bin.ts'), 'init', ...args], {
          cwd: dir,
          encoding: 'utf8',
        });
        expect(result.status, result.stderr).toBe(0);
        return result.stdout;
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const read = (path: string): string => readFileSync(path, 'utf8');

  it('takes a CLAUDE.md that is a symbolic link to AGENTS.md for an import', () => {
    project((dir, init) => {
      writeFileSync(join(dir, 'AGENTS.md'), '# Mine\n');
      symlinkSync('AGENTS.md', join(dir, 'CLAUDE.md'));
      const out = init();
      expect(out).toContain('wrote AGENTS.md');
      expect(out).not.toContain('does not import');
      expect(read(join(dir, 'CLAUDE.md'))).toBe(`# Mine\n\n${LF}\n`);
    });
  });

  it.each(['CLAUDE.md', `.claude/CLAUDE${MD}`])(
    'does not write AGENTS.md, a link to %s',
    (name) => {
      project((dir, init) => {
        mkdirSync(join(dir, '.claude'));
        writeFileSync(join(dir, name), '# Mine\n');
        symlinkSync(name, join(dir, 'AGENTS.md'));
        expect(init()).toContain('which typeshade init does not edit');
        expect(read(join(dir, name))).toBe('# Mine\n');
      });
    },
  );

  it('creates no CLAUDE.md through a link to an absent file', () => {
    project((dir, init) => {
      symlinkSync('CLAUDE.md', join(dir, 'AGENTS.md'));
      expect(init()).toContain('AGENTS.md is a link to an absent file');
      expect(existsSync(join(dir, 'CLAUDE.md'))).toBe(false);
    });
  });
});

describe('the section against the package (0205)', () => {
  const pkg = (path: string) =>
    JSON.parse(readFileSync(join(REPO, path), 'utf8')) as {
      name: string;
      bin?: Record<string, string>;
      files: string[];
    };

  it('names a command, a guide and generated files that the package has', () => {
    const commands = [...LF.matchAll(/`npx (\S+) (\S+)`/g)];
    expect([...new Set(commands.map((match) => match[2]))].sort()).toEqual([
      'check',
      'init',
      'sync',
    ]);
    for (const [, bin, command] of commands) {
      expect(Object.keys(pkg('packages/cli/package.json').bin!)).toContain(bin!);
      expect(USAGE).toContain(`${bin} ${command} `);
    }
    expect(LF).toContain('`AUTHORING.md` of the installed `typeshade` package');
    expect(pkg('package.json').name).toBe('typeshade');
    expect(pkg('package.json').files).toContain('AUTHORING.md');
    expect(LF).toContain('`*.shade.ts`');
    const view = hostViewPath('*.shade.ts');
    expect(view).toBe('*.shade.typeshade.ts');
    expect(LF).toContain(`\`${view}\``);
  });

  it('gives a repair that removes the errors it names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-repair-'));
    try {
      const write = (name: string, text: string) => {
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), text);
      };
      write('package.json', PACKAGE);
      write(
        'node_modules/typeshade/package.json',
        JSON.stringify({ name: 'typeshade', exports: { './shade': './shade.d.ts' } }),
      );
      write('node_modules/typeshade/shade.d.ts', SHADE_DTS);
      write(
        'src/a.shade.ts',
        '"use typeshade";\nexport function f(x: f32): f32 {\n  return x;\n}\n',
      );
      const compilerOptions = {
        module: 'esnext',
        moduleResolution: 'bundler',
        types: ['typeshade/shade'],
        noEmit: true,
      };
      const shade = (options: object) =>
        write(
          'tsconfig.shade.json',
          JSON.stringify({ compilerOptions: options, include: ['**/*.shade.ts'] }),
        );
      const tsc = () =>
        spawnSync(
          'node',
          [join(REPO, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.shade.json'],
          { cwd: dir, encoding: 'utf8' },
        ).stdout;
      const init = () =>
        spawnSync('bun', [join(REPO, 'src/cli/bin.ts'), 'init'], { cwd: dir, encoding: 'utf8' });

      shade(compilerOptions);
      const broken = tsc();
      for (const name of ['Pick', 'Record', 'length'])
        expect(broken).toContain(`Duplicate identifier '${name}'`);
      const repaired = init();
      expect(repaired.status, repaired.stderr).toBe(0);
      expect(tsc()).toBe('');

      shade({ ...compilerOptions, lib: ['ES2022'] });
      const conflict = init();
      expect(conflict.status).toBe(2);
      expect(conflict.stderr).toContain(
        'tsconfig.shade.json: compilerOptions.lib conflicts with []',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
