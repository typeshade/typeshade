import type { CliHost } from '../run.js';
import { resolvePath } from '../paths.js';
import type { DriverLink, DriverRecord } from '../../compiler/explain/report.js';
import { openBrowser, type OpenBrowser } from './browser.js';
import { countSlots, unread, type Count } from './count.js';
import { findEdge, profileOf } from './edge.js';
import { linkAll, type Outcome } from './launches.js';
import type { LinkResult, Shaders } from './page.js';
import type { SystemHost } from './system.js';
import { inTemporaryFolder } from './temporary.js';

export const LIMIT_MS = 5 * 60_000;

export interface LinkedRow {
  readonly entry: string;
  readonly shown: string;
  readonly stage: keyof Shaders;
  readonly program: Shaders;
  readonly link: DriverLink;
  readonly fullScreenReads: readonly string[];
}

export interface Driver {
  measure(rows: readonly LinkedRow[]): ReadonlyMap<LinkedRow, DriverRecord>;
}

const SYSTEMS: Readonly<Record<string, string>> = { darwin: 'macOS', linux: 'Linux' };

interface Refused {
  readonly notReported: string;
  readonly log: string;
}

function refusedLink({ stage, fullScreenReads: reads }: LinkedRow, link: LinkResult): Refused {
  const other = stage === 'vertex' ? 'fragment' : 'vertex';
  const broken = [stage, other].find((s) => !link.compiled[s as keyof Shaders]);
  if (broken !== undefined)
    return {
      notReported: `the ${broken} shader did not compile in the browser`,
      log: link.logs[broken as keyof Shaders],
    };
  const cause =
    reads.length === 0
      ? ''
      : `. The entry takes ${reads.join(', ')}, and the full-screen vertex shader writes only ` +
        'the position. If that is the cause, add a @vertex entry to the file';
  return { notReported: `the link was refused on this machine${cause}`, log: link.logs.program };
}

interface Program {
  readonly shaders: Shaders;
  readonly rows: readonly LinkedRow[];
}

function programsOf(rows: readonly LinkedRow[]): readonly Program[] {
  const byText = new Map<string, LinkedRow[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.program.vertex, row.program.fragment]);
    byText.set(key, [...(byText.get(key) ?? []), row]);
  }
  return [...byText.values()].map((same) => ({ shaders: same[0]!.program, rows: same }));
}

const nameOf = ({ rows }: Program): string =>
  (rows.find((r) => r.stage === 'fragment') ?? rows[0]!).shown;

function measureAll(
  host: CliHost,
  system: SystemHost,
  browser: OpenBrowser,
  rows: readonly LinkedRow[],
): ReadonlyMap<LinkedRow, DriverRecord> {
  const programs = programsOf(rows);
  const outcomes = linkAll(programs, nameOf, ({ programs: some, how }) => {
    host.stderr(`typeshade explain: starting ${browser.name} ${how}\n`);
    return browser.link(some.map((p) => p.shaders));
  });
  const jobs = programs.flatMap((program) => {
    const outcome = outcomes.get(program)!;
    if ('why' in outcome || !outcome.link.linked) return [];
    return (['vertex', 'fragment'] as const).flatMap((stage) => {
      const row = program.rows.find((r) => r.stage === stage);
      return row === undefined || outcome.link.hlsl[stage] === null
        ? []
        : [{ program, stage, shown: row.shown, link: outcome.link }];
    });
  });
  const counts = new Map<Program, Partial<Record<keyof Shaders, Count>>>();
  jobs.forEach(({ program, stage, shown, link }, i) => {
    host.stderr(
      `typeshade explain: counting the instructions of ${shown} ` +
        `(${String(i + 1)} of ${String(jobs.length)})\n`,
    );
    const request = {
      dll: browser.dll,
      hlsl: link.hlsl[stage]!,
      profile: profileOf(link.renderer, stage),
      stage,
      limitMs: LIMIT_MS,
    };
    const count = inTemporaryFolder(host, system, (work) =>
      countSlots(host, system, work, request),
    );
    counts.set(program, {
      ...counts.get(program),
      [stage]: typeof count === 'string' ? unread(count) : count,
    });
  });
  const recordOf = (row: LinkedRow, program: Program, outcome: Outcome): DriverRecord => {
    if ('why' in outcome) return { notReported: outcome.why, ...row.link };
    const { link } = outcome;
    if (!link.linked) return { ...refusedLink(row, link), ...row.link };
    const { compiler, instructionSlots, notReported } =
      counts.get(program)?.[row.stage] ??
      unread(`${browser.name} gave no HLSL for the ${row.stage} shader`);
    return {
      compiler,
      browser: browser.shown,
      renderer: link.renderer,
      ...row.link,
      linkMilliseconds: Math.round(link.milliseconds),
      instructionSlots,
      ...(notReported === undefined ? {} : { notReported }),
    };
  };
  return new Map(
    programs.flatMap((program) =>
      program.rows.map((row) => [row, recordOf(row, program, outcomes.get(program)!)] as const),
    ),
  );
}

export function openDriver(
  host: CliHost,
  system: SystemHost | undefined,
  given?: string,
): Driver | string {
  if (system?.platform !== 'win32') {
    const name = system === undefined ? 'not Windows' : SYSTEMS[system.platform];
    return (
      "--driver fxc needs Windows: FXC is Microsoft's compiler, and this system is " +
      `${name ?? system!.platform}. Run it on Windows, or leave out --driver.`
    );
  }
  const path = given === undefined ? findEdge(host, system) : resolvePath(host.cwd, given);
  if (path === undefined)
    return (
      '--driver fxc needs Microsoft Edge, and msedge.exe is not under Program Files (x86), ' +
      'Program Files or LocalAppData. Install Edge, name another Chromium with --browser, or ' +
      'leave out --driver.'
    );
  if (host.kind(path) !== 'file')
    return (
      `--browser: no file at ${path}. Name the executable of a Chromium: Chrome, Edge, or the ` +
      'Chromium of Playwright.'
    );
  let browser: OpenBrowser | undefined;
  return {
    measure(rows) {
      if (rows.length === 0) return new Map();
      browser ??= openBrowser(host, system, { path, given: given !== undefined }, LIMIT_MS);
      return measureAll(host, system, browser, rows);
    },
  };
}
