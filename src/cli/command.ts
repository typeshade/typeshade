import { isSymbolicLink, type LinkFs } from '../compiler/ts/host-face/view-link.js';
import { runWatched, type SpawnSync } from './explain/watch.js';
import { runCli, type CliHost } from './run.js';

interface NodeFs extends LinkFs {
  readFileSync(path: string, encoding: 'utf8'): string;
  writeFileSync(path: string, text: string): void;
  realpathSync(path: string): string;
  mkdtempSync(prefix: string): string;
  rmSync(
    path: string,
    options: {
      recursive: true;
      force: true;
      maxRetries: number;
      retryDelay: number;
    },
  ): void;
  readdirSync(path: string): string[];
  statSync(
    path: string,
    options: { throwIfNoEntry: false },
  ): { isFile(): boolean; isDirectory(): boolean } | undefined;
}

interface NodeProcess {
  readonly argv: readonly string[];
  readonly execPath: string;
  readonly platform: string;
  cwd(): string;
  readonly env: Readonly<Record<string, string | undefined>> & {
    readonly HOME?: string;
    readonly USERPROFILE?: string;
  };
  exitCode?: number;
  readonly stdout: { write(text: string): unknown };
  readonly stderr: { write(text: string): unknown };
}

interface NodeUrl {
  fileURLToPath(url: URL): string;
  pathToFileURL(path: string): URL;
}

function versionDifference(project: string, launcher: string): string {
  return (
    `typeshade: this project has typeshade ${project}, and @typeshade/cli is ${launcher}. ` +
    'The two must have one version.\n' +
    `Install it: npm install -D typeshade@${project} @typeshade/cli@${project}\n` +
    `Or run the command of the project's version: npx @typeshade/cli@${project}\n`
  );
}

export async function runCommand(launcherVersion?: string): Promise<void> {
  const fsModule: string = 'node:fs';
  const fs = (await import(fsModule)) as NodeFs;
  const urlModule: string = 'node:url';
  const { fileURLToPath, pathToFileURL } = (await import(urlModule)) as NodeUrl;
  const childModule: string = 'node:child_process';
  const { spawnSync } = (await import(childModule)) as { spawnSync: SpawnSync };
  const osModule: string = 'node:os';
  const { tmpdir } = (await import(osModule)) as { tmpdir(): string };
  const proc = (globalThis as unknown as { process: NodeProcess }).process;

  // Why: the `pathname` of a file URL is `/D:/...` on Windows (#384).
  function packageVersion(): string {
    for (const up of ['../../package.json', '../../../package.json']) {
      try {
        const manifest = JSON.parse(
          fs.readFileSync(fileURLToPath(new URL(up, import.meta.url)), 'utf8'),
        ) as { name?: string; version?: string };
        if (manifest.name === 'typeshade' && manifest.version !== undefined)
          return manifest.version;
      } catch {
        continue;
      }
    }
    return 'unknown';
  }

  const version = packageVersion();
  if (launcherVersion !== undefined && launcherVersion !== version) {
    proc.stderr.write(versionDifference(version, launcherVersion));
    proc.exitCode = 2;
    return;
  }

  const host: CliHost = {
    cwd: proc.cwd().replace(/\\/g, '/'),
    home: (proc.env.HOME ?? proc.env.USERPROFILE)?.replace(/\\/g, '/'),
    readFile(path) {
      try {
        return fs.readFileSync(path, 'utf8');
      } catch {
        return undefined;
      }
    },
    writeFile: (path, text) => fs.writeFileSync(path, text),
    kind(path) {
      try {
        const stat = fs.statSync(path, { throwIfNoEntry: false });
        return stat?.isDirectory() ? 'directory' : stat?.isFile() ? 'file' : undefined;
      } catch {
        return undefined;
      }
    },
    isSymbolicLink: (path) => isSymbolicLink(fs, path),
    realPath(path) {
      try {
        return fs.realpathSync(path).replace(/\\/g, '/');
      } catch {
        return undefined;
      }
    },
    list: (path) => fs.readdirSync(path),
    stdout: (text) => void proc.stdout.write(text),
    stderr: (text) => void proc.stderr.write(text),
    system: {
      platform: proc.platform,
      env: proc.env,
      newTemporaryFolder: () => fs.mkdtempSync(`${tmpdir()}/typeshade-driver-`).replace(/\\/g, '/'),
      removeFolder: (path) =>
        fs.rmSync(path, {
          recursive: true,
          force: true,
          maxRetries: 20,
          retryDelay: 250,
        }),
      fileUrl: (path) => pathToFileURL(path).href,
      run: (request) => runWatched(spawnSync, proc.execPath, proc.env, request),
    },
  };

  proc.exitCode = runCli(proc.argv.slice(2), host, { version });
}
