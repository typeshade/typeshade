import type { CliHost } from '../run.js';
import { runCli } from '../run.js';
import { VERSION_SCRIPT } from './edge.js';
import { SLOTS_SCRIPT } from './slots.js';
import type { RunRequest, RunResult, SystemHost } from './system.js';

export const NVIDIA =
  'ANGLE (NVIDIA, NVIDIA GeForce RTX 2080 (0x00001E87) Direct3D11 vs_5_0 ps_5_0, D3D11)';
export const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const APPLICATION = EDGE.slice(0, EDGE.lastIndexOf('/'));

export interface Logs {
  readonly vertex?: string;
  readonly fragment?: string;
  readonly program?: string;
}

export interface OneLaunch {
  readonly outcome?: RunResult['outcome'];
  readonly answered?: number;
  readonly lostAt?: number;
  readonly renderer?: string;
  readonly rendererAt?: Readonly<Record<number, string>>;
}

export interface Answers {
  readonly platform?: string;
  readonly cwd?: string;
  readonly noEdge?: boolean;
  readonly renderer?: string;
  readonly logs?: Logs;
  readonly launch?: (launch: number, programs: readonly Linked[]) => OneLaunch;
  readonly edge?: RunResult['outcome'];
  readonly slots?: RunResult;
  readonly profileUnused?: boolean;
  readonly translated?: string;
  readonly version?: string;
  readonly versionOutcome?: RunResult['outcome'];
  readonly product?: string;
  readonly remove?: 'throws' | 'leaves';
  readonly noTemporary?: boolean;
}

export interface Linked {
  readonly vertex: string;
  readonly fragment: string;
}

const translatedOf = (program: number, stage: string): string =>
  `x\n// COMPILER INPUT HLSL BEGIN\n// ${stage} ${String(program)}\n// COMPILER INPUT HLSL END\n`;

const FIRST_SLOTS = { vertex: 620, fragment: 14900 } as const;

function slotsOf(hlsl: string): number {
  const said = /\/\/ (vertex|fragment) (\d+)/.exec(hlsl);
  return said === null ? 1 : FIRST_SLOTS[said[1] as 'vertex' | 'fragment'] + Number(said[2]);
}

const base64 = (text: string): string => Buffer.from(text).toString('base64');

const dom = (results: readonly object[]): string =>
  `<html><body>TYPESHADE-RESULT:${base64(JSON.stringify(results))}:END</body></html>`;

export function programsIn(page: string): readonly Linked[] {
  const all = JSON.parse(/const PROGRAMS = (\[.*?\]);\n/.exec(page)![1]!) as [string, string][];
  const text = (b: string): string => Buffer.from(b, 'base64').toString();
  return all.map(([vertex, fragment]) => ({ vertex: text(vertex), fragment: text(fragment) }));
}

function answerOf(
  answers: Answers,
  lost: boolean,
  renderer: string | undefined,
  index: number,
): object {
  const { vertex = '', fragment = '', program = '' } = answers.logs ?? {};
  const linked = !lost && vertex + fragment + program === '';
  return {
    renderer: renderer ?? answers.renderer ?? NVIDIA,
    compiled: [vertex === '', fragment === ''],
    linked,
    lost,
    milliseconds: 41800.4 + 1000 * index,
    logs: [vertex, fragment, program],
    translated: ['vertex', 'fragment'].map((stage) =>
      linked ? (answers.translated ?? translatedOf(index, stage)) : '',
    ),
  };
}

export function standIn(
  argv: readonly string[],
  sources: Readonly<Record<string, string>>,
  answers: Answers = {},
) {
  const files = new Map<string, string>(Object.entries(sources));
  if (answers.noEdge !== true) files.set(EDGE, '');
  files.set(`${APPLICATION}/159.0.4402.78/d3dcompiler_47.dll`, '');
  files.set(`${APPLICATION}/160.0.0.1/d3dcompiler_47.dll`, '');
  const out: string[] = [];
  const err: string[] = [];
  const runs: RunRequest[] = [];
  const pages: string[] = [];
  const seeds: (string | undefined)[] = [];
  const hlsl: string[] = [];
  const seen: string[] = [];
  const numberOf = (program: Linked): number => {
    const key = JSON.stringify(program);
    if (!seen.includes(key)) seen.push(key);
    return seen.indexOf(key);
  };
  let folders = 0;
  const under = (path: string): readonly string[] =>
    [...files.keys()].filter((f) => f.startsWith(`${path}/`));
  const system: SystemHost = {
    platform: answers.platform ?? 'win32',
    env: {
      'ProgramFiles(x86)': 'C:/Program Files (x86)',
      SystemRoot: 'C:/Windows',
    },
    newTemporaryFolder() {
      if (answers.noTemporary === true) throw new Error('ENOSPC: no space left on device');
      return `/temp/${String(++folders)}`;
    },
    makeFolder: () => {},
    removeFolder(path) {
      if (answers.remove === 'leaves') return;
      if (answers.remove === 'throws') throw new Error('busy');
      under(path).forEach((f) => files.delete(f));
    },
    fileUrl: (path) => `file://${path}`,
    run(request) {
      runs.push(request);
      if (request.args.includes(VERSION_SCRIPT)) {
        const version = answers.version ?? '159.0.4402.78';
        const product = base64(answers.product ?? 'Microsoft Edge');
        return {
          outcome: answers.versionOutcome ?? 'ok',
          stdout: `version: ${version}\r\nname: ${product}\r\n`,
        };
      }
      if (request.args.includes(SLOTS_SCRIPT)) {
        const text = files.get(request.env!['TYPESHADE_HLSL']!)!;
        hlsl.push(text);
        return (
          answers.slots ?? {
            outcome: 'ok',
            stdout: `version: 10.0.28000.2270\r\n// Approximately ${String(slotsOf(text))} instruction slots used\r\n`,
          }
        );
      }
      const profile = request.args
        .find((a) => a.startsWith('--user-data-dir='))!
        .slice(16)
        .replace(/\\/g, '/');
      seeds.push(files.get(`${profile}/Local State`));
      if (answers.profileUnused !== true) files.set(`${profile}/Default/Preferences`, '');
      const page = files.get(request.args.at(-1)!.slice('file://'.length))!;
      pages.push(page);
      const programs = programsIn(page);
      const said = answers.launch?.(pages.length, programs) ?? {};
      const outcome = said.outcome ?? answers.edge ?? 'ok';
      const results = programs
        .slice(0, said.lostAt === undefined ? said.answered : said.lostAt + 1)
        .map((program, i) =>
          answerOf(
            answers,
            i === said.lostAt,
            said.rendererAt?.[i] ?? said.renderer,
            numberOf(program),
          ),
        );
      return { outcome, stdout: outcome === 'ok' ? dom(results) : '' };
    },
  };
  const host: CliHost = {
    cwd: answers.cwd ?? '/p',
    readFile: (path) => files.get(path),
    writeFile: (path, text) => void files.set(path, text),
    kind: (path) => (files.has(path) ? 'file' : under(path).length > 0 ? 'directory' : undefined),
    isSymbolicLink: () => false,
    realPath: (path) => path,
    list: (path) => [...new Set(under(path).map((f) => f.slice(path.length + 1).split('/')[0]!))],
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
    system,
  };
  const status = runCli(argv, host, { version: '0.0.0' });
  return {
    status,
    out: out.join(''),
    err: err.join(''),
    runs,
    pages,
    seeds,
    hlsl,
    temporary: under('/temp'),
  };
}
