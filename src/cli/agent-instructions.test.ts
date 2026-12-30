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
import { runCli, type CliHost } from './run.js';
import { USAGE } from './usage.js';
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

interface HostFaults {
  readonly real?: Record<string, string>;
  readonly refuses?: () => string | undefined;
}

function app(
  extra: Record<string, string> = {},
  root = '/repo/app',
  home?: string,
  faults: HostFaults = {},
) {
  const reads: string[] = [];
  const files: Record<string, string> = { [`${root}/package.json`]: PACKAGE };
  for (const [name, text] of Object.entries(extra))
    files[/^(?:[A-Z]:)?\//.test(name) ? name : `${root}/${name}`] = text;
  const out: string[] = [];
  const err: string[] = [];
  const writes: string[] = [];
  const host: CliHost = {
    cwd: root,
    home,
    readFile: (p) => {
      reads.push(p);
      return files[faults.real?.[p] ?? p];
    },
    writeFile: (p, text) => {
      if (p === faults.refuses?.()) throw new Error(`${p}: refused`);
      files[p] = text;
      writes.push(p);
    },
    isSymbolicLink: () => false,
    realPath: (p) => faults.real?.[p] ?? p,
    kind: (p) =>
      Object.hasOwn(files, faults.real?.[p] ?? p)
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
    reads,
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

  it('does not look at the root of the file system', () => {
    for (const [root, top, below] of [
      ['/repo/app', '/CLAUDE.md', `/repo/CLAUDE${MD}`],
      ['C:/repo/app', `C:/CLAUDE${MD}`, `C:/repo/CLAUDE${MD}`],
    ] as const) {
      const skipped = app({ [top]: '' }, root);
      expect(skipped.run()).toBe(0);
      expect(skipped.hint()).toEqual([]);
      const named = app({ [below]: '' }, root);
      expect(named.run()).toBe(0);
      expect(named.hint()[0]).toContain(`Add the line @app/AGENTS${MD} to `);
    }
  });

  it('knows the file of the user by its real path', () => {
    const file = `/home/u/.claude/CLAUDE${MD}`;
    const real = { [file]: `/data/u/.claude/CLAUDE${MD}` };
    const a = app({ [`/data/u/.claude/CLAUDE${MD}`]: '' }, '/home/u/app', '/data/u', { real });
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it.each([
    ['on one line', '<!-- @AGENTS.md -->\n'],
    ['over lines', '<!--\n@AGENTS.md\n-->\n'],
    ['with no end', '<!--\n@AGENTS.md\n'],
  ])('does not take an import in a block comment %s', (_, text) => {
    const a = app({ 'CLAUDE.md': text });
    expect(a.run()).toBe(0);
    expect(a.hint()).toHaveLength(1);
  });

  it.each([
    ['after a block comment', '<!--\n```\n-->\n@AGENTS.md\n'],
    ['on the line that ends one', '<!-- a --> @AGENTS.md\n'],
    ['after a line that starts with a code span', '```npm test``` runs\n\n@AGENTS.md\n'],
  ])('takes an import %s', (_, text) => {
    const a = app({ 'CLAUDE.md': text });
    expect(a.run()).toBe(0);
    expect(a.hint()).toEqual([]);
  });

  it('reads each imported file once', () => {
    const many = ['a', 'b', 'c', 'd'].map((name) => `@${name}${MD}`).join(' ');
    const files = Object.fromEntries(['a', 'b', 'c', 'd'].map((name) => [`${name}${MD}`, many]));
    const a = app({ 'CLAUDE.md': many, ...files });
    expect(a.run()).toBe(0);
    expect(a.reads.filter((path) => path === `/repo/app/a${MD}`)).toHaveLength(1);
    expect(a.hint()).toHaveLength(1);
  });

  it('reads a long run of backticks fast', () => {
    const text = `a ${'`'.repeat(4000)}${'b'.repeat(100000)}\n@AGENTS${MD}\n`;
    const a = app({ 'CLAUDE.md': text });
    const started = performance.now();
    expect(a.run()).toBe(0);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(a.hint()).toEqual([]);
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
});

describe('a link that Git checked out as text (0205)', () => {
  it.each([
    ['CLAUDE.md', 'CLAUDE.md'],
    [`docs/ai${MD}`, `docs/ai${MD}`],
    ['../shared/rules.txt', '../shared/rules.txt'],
    [`my rules${MD}`, `my rules${MD}`],
  ])('is not written: %s', (text, target) => {
    const a = app({ 'AGENTS.md': text, [target]: '# Mine\n' });
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe(text);
    expect(a.out()).toContain(
      `AGENTS.md is a link to ${text}, so typeshade init did not write the TypeShade section.\n`,
    );
    expect(a.out()).not.toContain('wrote AGENTS.md');
    expect(a.run()).toBe(0);
    expect(a.out()).toBe('TypeShade setup is up to date.\n');
  });

  it.each(['# Mine', '@docs/rules', 'Run the tests.'])('is not a file that says %s', (text) => {
    const a = app({ 'AGENTS.md': text });
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe(`${text}\n\n${LF}\n`);
  });
});

describe('markers in Markdown code (0205)', () => {
  const marked = '<!-- typeshade:begin -->\nMY OWN NOTES\n<!-- typeshade:end -->';

  it.each([
    ['a backtick fence', `# Mine\n\n\`\`\`md\n${marked}\n\`\`\`\n\ntail\n`],
    ['a tilde fence', `~~~\n${marked}\n~~~\n`],
    ['a longer fence', `\`\`\`\`\n\`\`\`\n${marked}\n\`\`\`\`\n`],
    ['a fence with CRLF', `\`\`\`\n${marked}\n\`\`\`\n`.replaceAll('\n', '\r\n')],
    ['a fence with one marker', '```\n<!-- typeshade:end -->\n```\n'],
  ])('leaves %s as it is, on a first set-up and later', (_, before) => {
    const eol = before.includes('\r\n') ? '\r\n' : '\n';
    const first = app({ 'AGENTS.md': before });
    expect(first.run()).toBe(0);
    expect(first.agents()).toStartWith(before);
    expect(first.agents()).toEndWith(`${agentSection(eol)}${eol}`);
    expect(first.run('--agents')).toBe(0);
    expect(first.writes).toEqual([]);
    const later = app();
    expect(later.run('--no-agents')).toBe(0);
    later.files[`/repo/app/AGENTS${MD}`] = before;
    expect(later.run()).toBe(0);
    expect(later.writes).toEqual([]);
  });

  it('renews the real section beside a fenced example', () => {
    const example = `\`\`\`\n${marked}\n\`\`\`\n`;
    const a = app({ 'AGENTS.md': `${example}\n${OLD}\n\n${example}` });
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe(`${example}\n${LF}\n\n${example}`);
  });

  it('reads no fence in a line that starts with a code span', () => {
    const a = app({ 'AGENTS.md': `\`\`\`npm test\`\`\` runs\n\n${OLD}\n` });
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe(`\`\`\`npm test\`\`\` runs\n\n${LF}\n`);
  });

  it('adds no section inside a fence that has no end', () => {
    const a = app({ 'AGENTS.md': '# Mine\n\n```\ncode\n' });
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe('# Mine\n\n```\ncode\n');
    expect(a.out()).toContain(
      'AGENTS.md ends inside a code fence, so typeshade init did not write the TypeShade section.\n',
    );
    expect(a.run()).toBe(0);
    expect(a.out()).toBe('TypeShade setup is up to date.\n');
  });
});

describe('a failed write of typeshade init (0205)', () => {
  it.each([
    'tsconfig.json',
    'tsconfig.shade.json',
    'package.json',
    'vite.config.ts',
    '.gitignore',
    'AGENTS.md',
  ])('does not lose the section: %s', (name) => {
    let refused: string | undefined = `/repo/app/${name}`;
    const a = app({}, '/repo/app', undefined, { refuses: () => refused });
    expect(a.run()).toBe(2);
    refused = undefined;
    expect(a.run()).toBe(0);
    expect(a.agents()).toBe(`${LF}\n`);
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

  const linked = (to: string) =>
    `AGENTS.md is a link to ${to}, so typeshade init did not write the TypeShade section.\n`;

  it.each([
    ['CLAUDE.md', ['CLAUDE.md'], 'CLAUDE.md'],
    ['the file under .claude', [`.claude/CLAUDE${MD}`], `.claude/CLAUDE${MD}`],
    ['another file', [`docs/ai${MD}`], `docs/ai${MD}`],
    ['a chain through CLAUDE.md', ['CLAUDE.md', `docs/ai${MD}`], `docs/ai${MD}`],
    ['a file that is not UTF-8', ['wide.txt'], 'wide.txt'],
  ])('does not write AGENTS.md, a link to %s', (_, chain, shown) => {
    project((dir, init) => {
      mkdirSync(join(dir, '.claude'));
      mkdirSync(join(dir, 'docs'));
      const body = shown === 'wide.txt' ? '#\0 \0' : '# Mine\n';
      writeFileSync(join(dir, shown), body);
      const links = ['AGENTS.md', ...chain.slice(0, -1)];
      links.forEach((link, i) => symlinkSync(chain[i]!, join(dir, link)));
      expect(init()).toContain(linked(shown));
      expect(read(join(dir, shown))).toBe(body);
      expect(existsSync(join(dir, 'tsconfig.shade.json'))).toBe(true);
      expect(init()).not.toContain('is a link');
    });
  });

  it('does not write a file outside the project through a link', () => {
    project((dir, init) => {
      const outside = `${dir}-outside.txt`;
      writeFileSync(outside, 'outside\n');
      try {
        symlinkSync(outside, join(dir, 'AGENTS.md'));
        expect(init()).toContain('AGENTS.md is a link to ');
        expect(read(outside)).toBe('outside\n');
      } finally {
        rmSync(outside, { force: true });
      }
    });
  });

  it('goes on with the set-up beside a link to a directory', () => {
    project((dir, init) => {
      mkdirSync(join(dir, 'docs'));
      symlinkSync('docs', join(dir, 'AGENTS.md'));
      expect(init()).toContain(linked('docs'));
    });
  });

  it.each(['CLAUDE.md', 'AGENTS.md'])('writes nothing through a link to an absent %s', (to) => {
    project((dir, init) => {
      symlinkSync(to, join(dir, 'AGENTS.md'));
      expect(init()).toContain(linked('an absent file'));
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
