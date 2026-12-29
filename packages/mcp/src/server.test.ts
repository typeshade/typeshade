import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { BROKEN, CLEAN } from '../../../src/mcp/fixtures.js';
import { testProject, type TestProject } from '../../../src/mcp/test-project.js';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const BUNDLE =
  process.env.TYPESHADE_MCP_BIN ?? fileURLToPath(new URL('../dist/index.js', import.meta.url));

beforeAll(() => {
  if (process.env.TYPESHADE_MCP_BIN !== undefined) return;
  execFileSync('bun', ['build.ts'], { cwd: PACKAGE, stdio: 'pipe' });
});

function textOf(result: { content?: unknown }): string {
  const content = (result.content ?? []) as { type: string; text?: string }[];
  return content.map((c) => c.text ?? '').join('\n');
}

describe('the server, over stdio', () => {
  let project: TestProject;
  let client: Client;

  beforeAll(async () => {
    expect([BUNDLE, existsSync(BUNDLE)]).toEqual([BUNDLE, true]);
    project = testProject({ 'shaders/clean.shade.ts': CLEAN, 'shaders/broken.shade.ts': BROKEN });
    client = new Client({ name: 'typeshade-mcp-test', version: '0.0.0' });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [BUNDLE, '--root', project.root],
        stderr: 'pipe',
      }),
    );
  });

  afterAll(async () => {
    await client.close();
    project.cleanup();
  });

  it('introduces itself, and tells the model to check after every edit', () => {
    expect(client.getServerVersion()?.name).toBe('typeshade');
    const instructions = client.getInstructions() ?? '';
    expect(instructions).toContain('"use typeshade"');
    expect(instructions).toContain('call `check` on it');
    const compiler = /compiler \d+\.\d+\.\d+ \(([0-9a-f]{7,}|unknown commit)\)/;
    expect(instructions).toMatch(compiler);
    const said = compiler.exec(instructions)?.[0];
    expect(client.getServerVersion()?.description).toBe(`Bundles the TypeShade ${said}.`);
  });

  it('takes the current spellings of an entry input and of a bind group', async () => {
    const result = await client.callTool({
      name: 'check',
      arguments: {
        source: `"use typeshade";
interface Tint { color: vec4 }
declare const tint: group<1, uniform<Tint>>;
@fragment
export function fs(uv: location<0, vec2>): location<0, vec4> {
  return tint.color * uv.x;
}
`,
      },
    });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toBe('<source>: no problems');
  });

  it('lists the nine tools, every one of them read-only', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'check',
      'compile',
      'definition',
      'docs',
      'explain',
      'hover',
      'outline',
      'references',
      'run',
    ]);
    for (const tool of tools) {
      expect([tool.name, tool.annotations?.readOnlyHint]).toEqual([tool.name, true]);
      expect([tool.name, (tool.description?.length ?? 0) > 40]).toEqual([tool.name, true]);
    }
  });

  it('answers a check with the diagnostics a model can act on', async () => {
    const result = await client.callTool({ name: 'check', arguments: { file: 'shaders' } });
    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain('error TS8004 [typeshade] shaders/broken.shade.ts:5:13');
    expect(text).toContain('No problems: shaders/clean.shade.ts');
  });

  it("reports the agent's mistake as a failed result it can read, not a protocol error", async () => {
    const result = await client.callTool({
      name: 'hover',
      arguments: { file: 'shaders/clean.shade.ts', line: 7, symbol: 'nothere' },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('"nothere" does not occur on line 7');
  });

  it('rejects arguments that do not fit the schema before any tool runs', async () => {
    const result = await client.callTool({ name: 'hover', arguments: { file: 'x', line: 0 } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/line/i);
  });

  it('runs a helper on the CPU', async () => {
    const result = await client.callTool({
      name: 'run',
      arguments: { file: 'shaders/clean.shade.ts', function: 'tint', args: [3] },
    });
    expect(textOf(result)).toBe('tint returned 1.5\nprecision: f32');
  });

  it('serves the ambient declarations as a resource', async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(['typeshade://ambient/shade.d.ts']);
    const { contents } = await client.readResource({ uri: 'typeshade://ambient/shade.d.ts' });
    const [first] = contents as { text?: string }[];
    expect(first.text).toContain('declare function mix(');
  });
});

describe('the roots the server reads under, without --root', () => {
  async function connect(cwd: string, roots?: string[]): Promise<Client> {
    const client = new Client(
      { name: 'typeshade-mcp-test', version: '0.0.0' },
      roots === undefined ? {} : { capabilities: { roots: { listChanged: true } } },
    );
    if (roots !== undefined) {
      client.setRequestHandler('roots/list', async () => ({
        roots: roots.map((root) => ({ uri: pathToFileURL(root).href })),
      }));
    }
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: [BUNDLE], cwd, stderr: 'pipe' }),
    );
    return client;
  }

  it('reads under the workspace folders the client reports, wherever it was started', async () => {
    const project = testProject({ 'shaders/clean.shade.ts': CLEAN });
    const client = await connect(tmpdir(), [project.root]);
    try {
      const result = await client.callTool({
        name: 'check',
        arguments: { file: 'shaders/clean.shade.ts' },
      });
      expect(textOf(result)).toBe('No problems: shaders/clean.shade.ts');
    } finally {
      await client.close();
      project.cleanup();
    }
  });

  it('reads under the directory it was started in when the client reports no roots', async () => {
    const project = testProject({ 'shaders/clean.shade.ts': CLEAN });
    const client = await connect(project.root);
    try {
      const result = await client.callTool({
        name: 'check',
        arguments: { file: 'shaders/clean.shade.ts' },
      });
      expect(textOf(result)).toBe('No problems: shaders/clean.shade.ts');
    } finally {
      await client.close();
      project.cleanup();
    }
  });
});

describe('the command line', () => {
  it('prints its usage, naming the compiler it carries', () => {
    const usage = execFileSync(process.execPath, [BUNDLE, '--help'], { encoding: 'utf8' });
    expect(usage).toMatch(/^typeshade-mcp \S+ \(compiler \d+\.\d+\.\d+ /);
    expect(usage).toContain('--root <dir>');
  });

  it('refuses an argument it does not know, and a root that does not exist', () => {
    const run = (args: string[]): string => {
      try {
        execFileSync(process.execPath, [BUNDLE, ...args], { encoding: 'utf8', stdio: 'pipe' });
      } catch (error) {
        return String((error as { stderr?: string }).stderr);
      }
      throw new Error('expected the process to fail');
    };
    expect(run(['--frobnicate'])).toContain('unknown argument: --frobnicate');
    expect(run(['--root', '/no/such/directory/anywhere'])).toContain('typeshade-mcp:');
  });
});
