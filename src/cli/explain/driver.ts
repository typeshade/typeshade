import type { CliHost } from '../run.js';
import {
  compilerDll,
  edgeArgs,
  edgeVersion,
  findEdge,
  isDirect3D11,
  powershell,
  profileOf,
} from './edge.js';
import { linkPage, readLink, type LinkResult } from './page.js';
import { readSlots, SLOTS_SCRIPT } from './slots.js';
import type { RunResult, SystemHost } from './system.js';
import type { DriverRecord } from './report.js';

export const LIMIT_MS = 5 * 60_000;

export interface LinkedPair {
  readonly vertex: string;
  readonly fragment: string;
  readonly linkedWith: string;
  readonly fullScreenReads: readonly string[];
}

export interface Driver {
  measure(pair: LinkedPair): DriverRecord;
}

const POLICY_NOTE =
  'typeshade explain: Edge did not use the profile folder that the command made. ' +
  'A policy of your company (UserDataDir) may set another one.\n';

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
    ? 'the link was refused on this machine; a browser console shows the log of the driver'
    : `the link was refused: the entry reads ${reads.join(', ')}, and the full-screen vertex ` +
        'shader writes only the position. Add a @vertex entry to the file';
}

function notLinked(pair: LinkedPair, link: LinkResult): string | undefined {
  if (link.renderer === '')
    return 'Edge gave no WebGL2 context, so nothing was linked. Check the graphics driver';
  if (!isDirect3D11(link.renderer))
    return (
      `FXC did not run: Edge drew with "${link.renderer}", which is not Direct3D 11. ` +
      'Run the command in a desktop session of Windows'
    );
  return link.linked ? undefined : refusedLink(pair);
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
  host.writeFile(source, link.hlsl);
  const profile = profileOf(link.renderer);
  const env = { TYPESHADE_DLL: dll, TYPESHADE_HLSL: source, TYPESHADE_PROFILE: profile };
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
  return unread('Windows did not let PowerShell load d3dcompiler_47.dll or read its answer');
}

export function openDriver(host: CliHost, system: SystemHost | undefined): Driver | string {
  if (system?.platform !== 'win32')
    return (
      "--driver fxc needs Windows: FXC is Microsoft's compiler, and this system is " +
      `${system?.platform ?? 'not Windows'}. Run it on Windows, or leave out --driver.`
    );
  const edge = findEdge(host, system);
  if (edge === undefined)
    return (
      '--driver fxc needs Microsoft Edge, and msedge.exe is not under Program Files (x86), ' +
      'Program Files or LocalAppData. Install Edge, or leave out --driver.'
    );
  let found: { readonly version: string | undefined } | undefined;
  return {
    measure(pair) {
      found ??= { version: edgeVersion(host, system, edge) };
      const { version } = found;
      const work = system.newTemporaryFolder();
      try {
        const profile = `${work}/profile`;
        const page = `${work}/link.html`;
        host.writeFile(page, linkPage(pair.vertex, pair.fragment));
        const ran = system.run({
          file: edge,
          args: edgeArgs(profile, system.fileUrl(page)),
          limitMs: LIMIT_MS,
        });
        const unused =
          ran.outcome !== 'not-started' &&
          (host.kind(profile) !== 'directory' || host.list(profile).length === 0);
        if (unused) host.stderr(POLICY_NOTE);
        const link = ran.outcome === 'limit' ? undefined : readLink(ran.stdout);
        if (link === undefined) return { notReported: noLink(edge, ran) };
        const why = notLinked(pair, link);
        if (why !== undefined) return { notReported: why };
        const dll = compilerDll(host, system, edge, version);
        const count = countSlots(host, system, work, dll, link);
        return {
          compiler: count.compiler,
          browser: version === undefined ? null : `Edge ${version}`,
          renderer: link.renderer,
          linkedWith: pair.linkedWith,
          linkMilliseconds: Math.round(link.milliseconds),
          instructionSlots: count.instructionSlots,
          ...(count.notReported === undefined ? {} : { notReported: count.notReported }),
        };
      } finally {
        try {
          system.removeFolder(work);
        } catch {
          host.stderr(NOT_REMOVED(work));
        }
      }
    },
  };
}
