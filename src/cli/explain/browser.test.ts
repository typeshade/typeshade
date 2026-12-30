import { describe, expect, it } from 'bun:test';
import type { CliHost } from '../run.js';
import { browserAt } from './edge.js';
import type { SystemHost } from './system.js';
import { EDGE, programsIn, standIn, type Answers } from './driver-fixtures.js';

const entry = (name: string, value: string): string =>
  `"use typeshade";\n@fragment export function ${name}(p: builtin<"position">): vec4 { return vec4(${value}); }\n`;

const CHROME = "C:/it's a $x [1]/크롬/chrome.exe";
const ASK = ['explain', '--driver', 'fxc'];

const run = (more: readonly string[], answers: Answers = {}) =>
  standIn(
    [...ASK, ...more, 'a.shade.ts'],
    {
      '/p/a.shade.ts': entry('fs', 'p.x'),
      [CHROME]: '',
      [CHROME.replace('chrome.exe', 'd3dcompiler_47.dll')]: '',
    },
    { version: '141.0.7390.37', product: 'Chromium', ...answers },
  );

const browserRun = (ran: ReturnType<typeof run>) =>
  ran.runs.find((r) => r.args.includes('--headless'))!;

describe('--browser (change 0232, rules 1 to 4)', () => {
  it('starts the named Chromium as Edge is started, with no Edge installed', () => {
    const ran = run(['--browser', CHROME], { noEdge: true });
    expect(ran.status).toBe(0);
    expect(ran.out).toContain(
      `  driver compiler: FXC, linked with a full-screen vertex shader
    link time on this machine      41.8 s   (Chromium 141.0.7390.37, NVIDIA GeForce RTX 2080, Direct3D 11)
`,
    );
    expect(ran.err).toContain('typeshade explain: starting Chromium once for 1 program\n');
    expect(browserRun(ran).file).toBe(CHROME);
    expect(browserRun(ran).args).toEqual(browserRun(run([])).args);
    expect(ran.seeds).toEqual(run([]).seeds);
    expect(ran.seeds[0]).toContain('os_password_blank');
    expect(ran.runs.at(-1)!.env!['TYPESHADE_DLL']).toBe(
      CHROME.replace('chrome.exe', 'd3dcompiler_47.dll'),
    );
    for (const { args, file } of ran.runs)
      if (file !== CHROME) expect(args.join('\n')).not.toContain('크롬');
  });

  it('stops with status 2 when no file is there, and without --driver', () => {
    const missing = run(['--browser=C:/no/chrome.exe']);
    expect([missing.status, missing.out, missing.runs]).toEqual([2, '', []]);
    expect(missing.err).toBe(
      'typeshade explain: --browser: no file at C:/no/chrome.exe. Name the executable of a ' +
        'Chromium: Chrome, Edge, or the Chromium of Playwright.\n',
    );
    const alone = standIn(['explain', '--browser', CHROME, 'a.shade.ts'], {});
    expect([alone.status, alone.err]).toEqual([
      2,
      'typeshade: --browser belongs to typeshade explain --driver fxc.\n',
    ]);
    expect(standIn([...ASK, 'a.shade.ts', '--browser'], {}).err).toStartWith(
      'typeshade: --browser needs the path of a Chromium, such as chrome.exe.\n',
    );
  });

  it('names the file when Windows gives no version', () => {
    const ran = run(['--browser', CHROME, '--format', 'json'], { version: '' });
    expect(ran.out).toContain('"browser": "chrome.exe"');
  });

  it('keeps the version that PowerShell printed before it failed', () => {
    const ran = run(['--browser', CHROME], { versionOutcome: 'failed' });
    expect(ran.out).toContain('(Chromium 141.0.7390.37, NVIDIA');
  });

  it('takes no version of which the end is missing', () => {
    const cut = {
      env: {},
      run: () => ({ outcome: 'limit', stdout: 'version: 141.0.7390.3' }),
    };
    const host = { list: () => [] } as unknown as CliHost;
    expect(browserAt(host, cut as unknown as SystemHost, CHROME).shown).toBe('chrome.exe');
  });

  it('takes a path on a share of the network', () => {
    const share = '//server/tools $x/chrome.exe';
    const argv = [...ASK, '--browser', String.raw`\\server\tools $x\chrome.exe`, 'a.shade.ts'];
    const files = { 'C:/p/a.shade.ts': entry('fs', 'p.x'), [share]: '' };
    const ran = standIn(argv, files, { cwd: 'C:/p' });
    expect([ran.status, browserRun(ran)?.file]).toEqual([0, share]);
  });

  it('says that a program is not a Chromium, once, and names its path', () => {
    const ran = run(['--browser', CHROME], { edge: 'failed', profileUnused: true });
    expect(ran.status).toBe(0);
    expect(ran.out).toContain(
      `FXC, no number: "${CHROME}" gave no result, so it may not be a Chromium. --browser takes ` +
        'Chrome, Edge, or the Chromium of Playwright\n',
    );
    expect(ran.err).not.toContain('UserDataDir');
    expect(ran.pages).toHaveLength(1);
  });

  it('still asks for Direct3D 11', () => {
    const ran = run(['--browser', CHROME], { renderer: 'SwiftShader' });
    expect(ran.out).toContain('FXC did not run: Chromium drew with "SwiftShader"');
    expect(ran.out).not.toContain('instruction slots');
  });
});

describe('one launch for the files of a call (change 0232, rules 5 to 8)', () => {
  const FILES = {
    '/p/a.shade.ts': entry('a', 'p.x'),
    '/p/b.shade.ts': entry('b', 'p.y'),
    '/p/c.shade.ts': entry('c', 'p.x'),
  };
  const all = (answers: Answers = {}) =>
    standIn([...ASK, 'a.shade.ts', 'b.shade.ts', 'c.shade.ts'], FILES, answers);

  it('links two texts that are the same once, and gives both entries the result', () => {
    const ran = all();
    expect(ran.pages).toHaveLength(1);
    expect(programsIn(ran.pages[0]!)).toHaveLength(2);
    expect(ran.err).toBe(`typeshade explain: starting Edge once for 2 programs
typeshade explain: counting the instructions of "a" of a.shade.ts (1 of 2)
typeshade explain: counting the instructions of "b" of b.shade.ts (2 of 2)
`);
  });

  const numbersIn = (out: string) =>
    [...out.matchAll(/^(\w+), @|this machine +(\S+) s|slots +(\d+)/gm)].map(
      (m) => m[1] ?? m[2] ?? m[3],
    );

  it('gives each entry the numbers of its own program', () => {
    expect(programsIn(all().pages[0]!)[0]!.fragment).toContain('vec4(p.x)');
    const numbers = ['a', '41.8', '14900', 'b', '42.8', '14901', 'c', '41.8', '14900'];
    expect(numbersIn(all().out)).toEqual(numbers);
    expect(numbersIn(all({ launch: (n) => (n === 1 ? { answered: 1 } : {}) }).out)).toEqual(
      numbers,
    );
  });

  it('keeps no answer after the first bad one, whatever came back later', () => {
    const files = { ...FILES, '/p/c.shade.ts': entry('c', 'p.z') };
    const ran = standIn([...ASK, 'a.shade.ts', 'b.shade.ts', 'c.shade.ts'], files, {
      launch: (n) => (n === 1 ? { rendererAt: { 1: 'SwiftShader' } } : {}),
    });
    expect(ran.err.match(/starting.*/g)).toEqual([
      'starting Edge once for 3 programs',
      'starting Edge again for "b" of b.shade.ts alone',
      'starting Edge again for "c" of c.shade.ts alone',
    ]);
    expect(ran.out).not.toContain('SwiftShader');
    expect(numbersIn(ran.out)).toEqual([
      'a',
      '41.8',
      '14900',
      'b',
      '42.8',
      '14901',
      'c',
      '43.8',
      '14902',
    ]);
  });

  it('starts one browser for each entry only after a first launch with no result', () => {
    const ran = all({ launch: (n) => (n === 1 ? { outcome: 'limit' } : {}) });
    expect(ran.err.match(/starting.*/g)).toEqual([
      'starting Edge once for 2 programs',
      'starting Edge again for "a" of a.shade.ts alone',
      'starting Edge again for "b" of b.shade.ts alone',
    ]);
    const files = ran.runs.filter((r) => r.file === EDGE);
    expect(files.map((r) => r.limitMs)).toEqual([300_000, 300_000, 300_000]);
    expect(new Set(files.map((r) => r.args.find((a) => a.startsWith('--user-data')))).size).toBe(3);
    expect(ran.out).not.toContain('no number');
  });

  it('stops after two launches with no result, and gives each entry the reason', () => {
    const ran = all({ edge: 'limit' });
    expect(ran.pages).toHaveLength(2);
    expect(
      ran.out.match(/no number: the link passed the limit of 5 minutes, and Edge was stopped/g),
    ).toHaveLength(3);
  });

  it('starts once when no launch can help', () => {
    for (const answers of [
      { edge: 'not-started' },
      { renderer: '' },
      { renderer: 'SwiftShader' },
    ] as const) {
      const ran = all(answers);
      expect(ran.pages).toHaveLength(1);
      expect(ran.out.match(/FXC, no number/g)).toHaveLength(3);
    }
  });
});
