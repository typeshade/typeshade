import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')) as {
    version: string;
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
    files: string[];
  };
const text = (path: string): string =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const mcp = read('../package.json');
const bun = (globalThis as { Bun?: { semver: { satisfies(v: string, range: string): boolean } } })
  .Bun!;

describe('the manifests of @typeshade/mcp', () => {
  it('depends on the TypeScript version that the compiler it bundles pins', () => {
    expect(mcp.dependencies['typescript']).toBe(
      read('../../../package.json').dependencies['typescript']!,
    );
  });

  it('takes the MCP SDK and the zod that the root tests it with', () => {
    const pinned = read('../../../package.json').devDependencies;
    expect(mcp.dependencies['@modelcontextprotocol/server']).toBe(
      pinned['@modelcontextprotocol/server']!,
    );
    expect(bun.semver.satisfies(pinned['zod']!, mcp.dependencies['zod']!)).toBe(true);
  });

  it('gives the plugin the version of the package', () => {
    expect(read('../.claude-plugin/plugin.json').version).toBe(mcp.version);
  });

  it('ships the plugin, the skill and the licence texts of the repository', () => {
    expect(mcp.files).toEqual(
      expect.arrayContaining(['dist', 'skills', '.claude-plugin', '.mcp.json', 'NOTICE']),
    );
    for (const file of ['LICENSE', 'NOTICE']) {
      expect(text(`../${file}`)).toBe(text(`../../../${file}`));
    }
  });
});
