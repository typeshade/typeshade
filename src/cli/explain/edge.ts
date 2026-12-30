import type { CliHost } from '../run.js';
import type { RunRequest, SystemHost } from './system.js';

export const VERSION_SCRIPT =
  '(Get-Item -LiteralPath $env:TYPESHADE_EDGE).VersionInfo.ProductVersion';

const VERSION_LIMIT_MS = 60_000;
const VERSION_FOLDER = /^\d+\.\d+\.\d+\.\d+$/;

const INSTALL_FOLDERS = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'] as const;

const windowsOf = (system: SystemHost): string => system.env['SystemRoot'] ?? 'C:/Windows';

export const powershell = (
  system: SystemHost,
  script: string,
  env: Readonly<Record<string, string>>,
  limitMs: number,
): RunRequest => ({
  file: `${windowsOf(system)}/System32/WindowsPowerShell/v1.0/powershell.exe`,
  args: ['-NoProfile', '-NonInteractive', '-Command', script],
  env: { ...env, PSModulePath: undefined },
  limitMs,
});

export function findEdge(host: CliHost, system: SystemHost): string | undefined {
  return INSTALL_FOLDERS.flatMap((name) => {
    const folder = system.env[name];
    return folder === undefined ? [] : [`${folder}/Microsoft/Edge/Application/msedge.exe`];
  }).find((path) => host.kind(path) === 'file');
}

const applicationOf = (edge: string): string => edge.slice(0, edge.lastIndexOf('/'));

const byNumber = (a: string, b: string): number => {
  const other = b.split('.').map(Number);
  const differences = a.split('.').map((part, i) => Number(part) - other[i]!);
  return differences.find((d) => d !== 0) ?? 0;
};

export interface EdgeVersion {
  readonly running: string | undefined;
  readonly folder: string | undefined;
}

export function edgeVersion(host: CliHost, system: SystemHost, edge: string): EdgeVersion {
  const ran = system.run(
    powershell(system, VERSION_SCRIPT, { TYPESHADE_EDGE: edge }, VERSION_LIMIT_MS),
  );
  const said = ran.stdout.trim();
  if (ran.outcome === 'ok' && VERSION_FOLDER.test(said)) return { running: said, folder: said };
  const folder = host
    .list(applicationOf(edge))
    .filter((name) => VERSION_FOLDER.test(name))
    .sort(byNumber)
    .at(-1);
  return { running: undefined, folder };
}

export function compilerDll(
  host: CliHost,
  system: SystemHost,
  edge: string,
  folder: string | undefined,
): string {
  const own = `${applicationOf(edge)}/${folder ?? ''}/d3dcompiler_47.dll`;
  return folder !== undefined && host.kind(own) === 'file'
    ? own
    : `${windowsOf(system)}/System32/d3dcompiler_47.dll`;
}

export const edgeArgs = (profile: string, url: string): readonly string[] => [
  '--headless',
  '--no-first-run',
  '--disable-background-networking',
  '--disable-sync',
  '--disable-gpu-shader-disk-cache',
  '--use-angle=d3d11',
  '--ignore-gpu-blocklist',
  '--disable-gpu-watchdog',
  '--do-not-de-elevate',
  `--user-data-dir=${profile.replace(/\//g, '\\')}`,
  '--dump-dom',
  url,
];

export const LOCAL_STATE = 'Local State';

export const NO_SIGN_IN_PROBE = JSON.stringify({
  password_manager: {
    os_password_blank: false,
    os_password_last_changed: '9223372036854775807',
  },
});

export const isDirect3D11 = (renderer: string): boolean => /Direct3D11|D3D11/.test(renderer);

export const profileOf = (renderer: string): string => /ps_\d_\d/.exec(renderer)?.[0] ?? 'ps_5_0';
