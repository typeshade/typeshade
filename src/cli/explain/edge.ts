import { visible } from '../../compiler/explain/visible.js';
import type { CliHost } from '../run.js';
import type { RunRequest, SystemHost } from './system.js';

export const VERSION_SCRIPT = `$v = (Get-Item -LiteralPath $env:TYPESHADE_BROWSER).VersionInfo
'version: ' + $v.ProductVersion
'name: ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v.ProductName))
`;

const EDGE_FILE = 'msedge.exe';
const DLL = 'd3dcompiler_47.dll';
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
    return folder === undefined ? [] : [`${folder}/Microsoft/Edge/Application/${EDGE_FILE}`];
  }).find((path) => host.kind(path) === 'file');
}

const applicationOf = (path: string): string => path.slice(0, path.lastIndexOf('/'));
const fileOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

const byNumber = (a: string, b: string): number => {
  const other = b.split('.').map(Number);
  const differences = a.split('.').map((part, i) => Number(part) - other[i]!);
  return differences.find((d) => d !== 0) ?? 0;
};

export interface Browser {
  readonly name: string;
  readonly shown: string;
  readonly folder: string | undefined;
}

const EDGE_PRODUCT = /^Microsoft Edge\b/;

function productIn(said: string): string | undefined {
  const base64 = /^name: ([A-Za-z0-9+/=]+)\s*$/m.exec(said)?.[1];
  if (base64 === undefined) return undefined;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const name = new TextDecoder().decode(bytes).trim();
  return name === '' ? undefined : visible(name).replace(EDGE_PRODUCT, 'Edge');
}

export function browserAt(host: CliHost, system: SystemHost, path: string): Browser {
  const ran = system.run(
    powershell(system, VERSION_SCRIPT, { TYPESHADE_BROWSER: path }, VERSION_LIMIT_MS),
  );
  const said = ran.outcome === 'ok' ? ran.stdout : '';
  const product = productIn(said);
  const file = visible(fileOf(path));
  const name = product ?? (file === EDGE_FILE ? 'Edge' : file);
  const written = /^version: (\S+)\s*$/m.exec(said)?.[1] ?? '';
  if (VERSION_FOLDER.test(written)) return { name, shown: `${name} ${written}`, folder: written };
  const folder = host
    .list(applicationOf(path))
    .filter((entry) => VERSION_FOLDER.test(entry))
    .sort(byNumber)
    .at(-1);
  return { name, shown: file, folder };
}

export function compilerDll(
  host: CliHost,
  system: SystemHost,
  browser: string,
  folder: string | undefined,
): string {
  const beside = applicationOf(browser);
  return (
    [...(folder === undefined ? [] : [`${beside}/${folder}`]), beside]
      .map((place) => `${place}/${DLL}`)
      .find((path) => host.kind(path) === 'file') ?? `${windowsOf(system)}/System32/${DLL}`
  );
}

export const browserArgs = (profile: string, url: string): readonly string[] => [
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

const PREFIX = { vertex: 'vs', fragment: 'ps' } as const;

export function profileOf(renderer: string, stage: keyof typeof PREFIX): string {
  const prefix = PREFIX[stage];
  return new RegExp(String.raw`\b${prefix}_\d_\d\b`).exec(renderer)?.[0] ?? `${prefix}_5_0`;
}
