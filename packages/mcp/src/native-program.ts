import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as module from 'node:module';
import * as path from 'node:path';
import * as url from 'node:url';
import { compilerHost } from '../../../src/compiler/ts/program/compiler-host.js';
import { ToolError } from '../../../src/mcp/errors.js';

type GetExePath = (modules: {
  fs: typeof fs;
  module: typeof module;
  path: typeof path;
  url: typeof url;
}) => string;

const PROBE_TIMEOUT_MS = 10_000;

let started: string | undefined;

async function nativeProgramPath(): Promise<string> {
  const manifest = module.createRequire(import.meta.url).resolve('typescript/package.json');
  const locator = path.join(path.dirname(manifest), 'lib', 'getExePath.js');
  const { default: getExePath } = (await import(url.pathToFileURL(locator).href)) as {
    default: GetExePath;
  };
  return getExePath({ fs, module, path, url });
}

export function startFailure(program: string, timeout = PROBE_TIMEOUT_MS): string | undefined {
  const { error, signal, status } = spawnSync(program, ['--version'], {
    stdio: 'ignore',
    windowsHide: true,
    killSignal: 'SIGKILL',
    timeout,
  });
  if (error !== undefined) return (error as NodeJS.ErrnoException).code ?? error.message;
  if (signal !== null) return `it ended on the signal ${signal}`;
  if (status !== 0) return `it ended with exit code ${status}`;
  return undefined;
}

function refusal(program: string, reason: string): ToolError {
  return new ToolError(
    `The TypeShade compiler cannot run because the system did not start ${program} (${reason}), ` +
      'so allow that program to run (its file permissions and your security software) and call ' +
      'the tool again.',
  );
}

export async function requireNativeProgram(): Promise<void> {
  if (!compilerHost().nativeTransportResolves()) return;
  let program: string;
  try {
    program = await nativeProgramPath();
  } catch (error) {
    throw refusal(
      "TypeScript's native program",
      error instanceof Error ? error.message.replace(/\.$/, '') : String(error),
    );
  }
  if (program === started) return;
  const reason = startFailure(program);
  if (reason !== undefined) throw refusal(`TypeScript's program ${program}`, reason);
  started = program;
}
