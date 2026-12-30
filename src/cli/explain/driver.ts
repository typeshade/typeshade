import type { CliHost } from '../run.js';
import {
  compilerDll,
  edgeArgs,
  edgeVersion,
  findEdge,
  isDirect3D11,
  LOCAL_STATE,
  NO_SIGN_IN_PROBE,
  powershell,
  profileOf,
  type EdgeVersion,
} from './edge.js';
import { linkPage, readLink, type LinkResult } from './page.js';
import { asAngleCompiles, readSlots, SLOTS_SCRIPT } from './slots.js';
import type { RunResult, SystemHost } from './system.js';
import type { DriverRecord, HostRecord } from '../../compiler/explain/report.js';

export const LIMIT_MS = 5 * 60_000;

export interface LinkedPair {
  readonly entry: string;
  readonly vertex: string;
  readonly fragment: string;
  readonly linkedWith: string;
  readonly fullScreenReads: readonly string[];
  readonly host?: HostRecord;
}

export interface Driver {
  measure(pair: LinkedPair, at: number, of: number): DriverRecord;
}

const POLICY_NOTE =
  'typeshade explain: Edge did not use the profile folder that the command made. ' +
  'A policy of your company (UserDataDir) may set another one.\n';

const asking = (entry: string, at: number, of: number): string =>
  `typeshade explain: asking FXC about "${entry}" (${String(at)} of ${String(of)}); ` +
  'a large shader can take minutes\n';

const SYSTEMS: Readonly<Record<string, string>> = { darwin: 'macOS', linux: 'Linux' };

const NOT_REMOVED = (folder: string): string =>
  `typeshade explain: could not remove the temporary folder ${folder}. Delete it by hand.\n`;

function noLink(edge: string, ran: RunResult): string {
  if (ran.outcome === 'limit')
    return 'the link passed the limit of 5 minutes, and Edge was stopped';
  if (ran.outcome === 'not-started') return `Edge could not be started from ${edge}`;
  return 'Edge gave no result. Run the command again, or check that Edge can run with --headless';
}

function refusedLink(pair: LinkedPair): string {
  const reads = pair.fullScreenReads;
  return reads.length === 0
    ? 'the link was refused on this machine; link it in your page, and the console of that ' +
        "browser shows the driver's log"
    : `the link was refused. The entry takes ${reads.join(', ')}, and the full-screen vertex ` +
        'shader writes only the position. If that is the cause, add a @vertex entry to the file';
}

function notLinked(pair: LinkedPair, link: LinkResult): string | undefined {
  if (link.renderer === '')
    return 'Edge gave no WebGL2 context, so nothing was linked. Check the graphics driver';
  if (!isDirect3D11(link.renderer))
    return (
      `FXC did not run: Edge drew with "${link.renderer}", which is not Direct3D 11. ` +
      'Run the command in a desktop session of Windows'
    );
  if (link.linked) return undefined;
  return link.emptyLog ? "Edge's graphics process stopped during the link" : refusedLink(pair);
}

interface Count {
  readonly compiler: string | null;
  readonly instructionSlots: number | null;
  readonly notReported?: string;
}

const unread = (why: string): Count => ({
  compiler: null,
  instructionSlots: null,
  notReported: why,
});

function countSlots(
  host: CliHost,
  system: SystemHost,
  work: string,
  dll: string,
  link: LinkResult,
): Count {
  if (link.hlsl === null) return unread('Edge gave no HLSL for the fragment shader');
  const source = `${work}/fragment.hlsl`;
  const compile = asAngleCompiles(link.hlsl);
  host.writeFile(source, compile.source);
  const profile = profileOf(link.renderer);
  const env = {
    TYPESHADE_DLL: dll,
    TYPESHADE_HLSL: source,
    TYPESHADE_PROFILE: profile,
    TYPESHADE_FLAGS: String(compile.flags),
  };
  const ran = system.run(powershell(system, SLOTS_SCRIPT, env, LIMIT_MS));
  if (ran.outcome === 'limit') return unread('the count passed the limit of 5 minutes');
  if (ran.outcome === 'not-started') return unread('Windows PowerShell could not be started');
  const read = readSlots(ran.stdout);
  if ('slots' in read)
    return {
      compiler: `d3dcompiler_47.dll ${read.version}, ${profile}`,
      instructionSlots: read.slots,
    };
  if ('refused' in read) return unread('FXC did not compile the HLSL with its first flags');
  return unread('PowerShell gave no count; Windows may forbid it to load d3dcompiler_47.dll');
}

export function openDriver(host: CliHost, system: SystemHost | undefined): Driver | string {
  if (system?.platform !== 'win32') {
    const name = system === undefined ? 'not Windows' : SYSTEMS[system.platform];
    return (
      "--driver fxc needs Windows: FXC is Microsoft's compiler, and this system is " +
      `${name ?? system!.platform}. Run it on Windows, or leave out --driver.`
    );
  }
  const edge = findEdge(host, system);
  if (edge === undefined)
    return (
      '--driver fxc needs Microsoft Edge, and msedge.exe is not under Program Files (x86), ' +
      'Program Files or LocalAppData. Install Edge, or leave out --driver.'
    );
  let found: EdgeVersion | undefined;
  let noted = false;
  const ask = (work: string, pair: LinkedPair, at: number, of: number): DriverRecord => {
    found ??= edgeVersion(host, system, edge);
    const { running, folder } = found;
    const profile = `${work}/profile`;
    const page = `${work}/link.html`;
    system.makeFolder(profile);
    host.writeFile(`${profile}/${LOCAL_STATE}`, NO_SIGN_IN_PROBE);
    host.writeFile(page, linkPage(pair.vertex, pair.fragment));
    host.stderr(asking(pair.entry, at, of));
    const ran = system.run({
      file: edge,
      args: edgeArgs(profile, system.fileUrl(page)),
      limitMs: LIMIT_MS,
    });
    const unused =
      ran.outcome !== 'not-started' && host.list(profile).every((name) => name === LOCAL_STATE);
    if (unused && !noted) host.stderr(POLICY_NOTE);
    noted ||= unused;
    const link = ran.outcome === 'limit' ? undefined : readLink(ran.stdout);
    if (link === undefined) return { notReported: noLink(edge, ran) };
    const why = notLinked(pair, link);
    if (why !== undefined) return { notReported: why };
    const count = countSlots(host, system, work, compilerDll(host, system, edge, folder), link);
    return {
      compiler: count.compiler,
      browser: running === undefined ? null : `Edge ${running}`,
      renderer: link.renderer,
      linkedWith: pair.linkedWith,
      ...(pair.host && { host: pair.host }),
      linkMilliseconds: Math.round(link.milliseconds),
      instructionSlots: count.instructionSlots,
      ...(count.notReported === undefined ? {} : { notReported: count.notReported }),
    };
  };
  const remove = (work: string): void => {
    let gone = false;
    try {
      system.removeFolder(work);
      gone = host.kind(work) === undefined;
    } catch {
      gone = false;
    }
    if (!gone) host.stderr(NOT_REMOVED(work));
  };
  return {
    measure(pair, at, of) {
      let work: string | undefined;
      try {
        work = system.newTemporaryFolder();
        return ask(work, pair, at, of);
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        return { notReported: `the command could not ask FXC: ${why}` };
      } finally {
        if (work !== undefined) remove(work);
      }
    },
  };
}
