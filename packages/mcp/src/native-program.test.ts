import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { CLEAN } from '../../../src/mcp/fixtures.js';
import { startFailure } from './native-program.js';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const BUNDLE =
  process.env.TYPESHADE_MCP_BIN ?? fileURLToPath(new URL('../dist/index.js', import.meta.url));
const PLATFORM = `@typescript/typescript-${process.platform}-${process.arch}`;
const COMPILER_TOOLS = [
  'check',
  'compile',
  'explain',
  'definition',
  'hover',
  'outline',
  'references',
  'run',
] as const;

const windows = process.platform === 'win32';

function packageDirectory(from: string, name: string): string {
  for (let at = dirname(from); at !== dirname(at); at = dirname(at)) {
    const candidate = join(at, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
  }
  throw new Error(`${name} is not installed above ${from}`);
}

function copiedInstall(): { bundle: string; program: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'typeshade-mcp-install-'));
  const modules = join(root, 'node_modules');
  mkdirSync(join(root, 'dist'));
  writeFileSync(join(root, 'package.json'), '{"type":"module"}\n');
  cpSync(BUNDLE, join(root, 'dist', 'index.js'));
  const typescript = packageDirectory(BUNDLE, 'typescript');
  cpSync(typescript, join(modules, 'typescript'), { recursive: true, dereference: true });
  const platform = packageDirectory(join(typescript, 'package.json'), PLATFORM);
  cpSync(platform, join(modules, PLATFORM), { recursive: true, dereference: true });
  for (const name of ['@modelcontextprotocol/server', 'zod']) {
    mkdirSync(dirname(join(modules, name)), { recursive: true });
    symlinkSync(packageDirectory(BUNDLE, name), join(modules, name), 'junction');
  }
  writeFileSync(join(root, 'clean.shade.ts'), CLEAN);
  return {
    bundle: join(root, 'dist', 'index.js'),
    program: join(modules, PLATFORM, 'lib', 'tsc'),
    root,
  };
}

function textOf(result: { content?: unknown }): string {
  const content = (result.content ?? []) as { type: string; text?: string }[];
  return content.map((c) => c.text ?? '').join('\n');
}

beforeAll(() => {
  if (process.env.TYPESHADE_MCP_BIN !== undefined) return;
  execFileSync('bun', ['build.ts'], { cwd: PACKAGE, stdio: 'pipe' });
});

describe('the server when the system refuses TypeScript 7.1 native program', () => {
  let install: ReturnType<typeof copiedInstall> | undefined;
  let client: Client | undefined;

  beforeAll(async () => {
    if (windows) return;
    install = copiedInstall();
    chmodSync(install.program, 0o644);
    client = new Client({ name: 'typeshade-mcp-test', version: '0.0.0' });
    await client.connect(
      new StdioClientTransport({
        command: 'node',
        args: [install.bundle, '--root', install.root],
        stderr: 'pipe',
      }),
    );
  });

  afterAll(async () => {
    await client?.close();
    if (install !== undefined) rmSync(install.root, { recursive: true, force: true });
  });

  const call = async (name: string, args: Record<string, unknown>) =>
    client!.callTool({ name, arguments: args });

  const argumentsOf = (name: (typeof COMPILER_TOOLS)[number]): Record<string, unknown> => {
    if (name === 'run') return { file: 'clean.shade.ts', function: 'tint', args: [3] };
    if (['check', 'compile', 'explain', 'outline'].includes(name)) {
      return { file: 'clean.shade.ts' };
    }
    return { file: 'clean.shade.ts', line: 7, symbol: 'tint' };
  };

  it.skipIf(windows)(
    'answers each compiler tool with one sentence, and stays up',
    async () => {
      for (const name of COMPILER_TOOLS) {
        const result = await call(name, argumentsOf(name));
        expect([name, result.isError]).toEqual([name, true]);
        expect([name, textOf(result)]).toEqual([
          name,
          `The TypeShade compiler cannot run because the system did not start TypeScript's program ${install!.program} (EACCES), so allow that program to run (its file permissions and your security software) and call the tool again.`,
        ]);
      }
      const docs = await call('docs', { name: 'mix' });
      expect(docs.isError).toBeFalsy();
      expect(textOf(docs)).toContain('mix');
      const { tools } = await client!.listTools();
      expect(tools.length).toBe(COMPILER_TOOLS.length + 1);
    },
    60_000,
  );

  it.skipIf(windows)(
    'answers normally once the system lets the program run',
    async () => {
      chmodSync(install!.program, 0o755);
      const result = await call('check', { file: 'clean.shade.ts' });
      expect(textOf(result)).toBe('No problems: clean.shade.ts');
    },
    60_000,
  );
});

describe('the start of the program', () => {
  it.skipIf(windows)('is given up on when it does not end, also when it ignores SIGTERM', () => {
    const root = mkdtempSync(join(tmpdir(), 'typeshade-mcp-hang-'));
    const program = join(root, 'tsc');
    writeFileSync(program, "#!/bin/sh\ntrap '' TERM\nexec sleep 30\n", { mode: 0o755 });
    try {
      const before = Date.now();
      expect(startFailure(program, 500)).toBe('ETIMEDOUT');
      expect(Date.now() - before).toBeLessThan(10_000);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
