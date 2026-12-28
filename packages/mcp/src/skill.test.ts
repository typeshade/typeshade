import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TS_CODES } from '../../../src/compiler/ts/codes.js';
import { compile } from '../../../src/compiler/ts/compile.js';
import { FOREIGN_NAMES } from '../../../src/compiler/ts/foreign-names.js';
import { Vocabulary } from '../../../src/mcp/vocabulary.js';

const PLUGIN = fileURLToPath(new URL('..', import.meta.url));
const SKILL = join(PLUGIN, 'skills/typeshade');

function skillFiles(): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.md'))
        out.push({ file: path.slice(SKILL.length + 1), text: readFileSync(path, 'utf8') });
    }
  };
  walk(SKILL);
  return out;
}

interface Block {
  readonly where: string;
  readonly files: Readonly<Record<string, string>>;
  readonly entry: string;
  readonly expect?: string;
}

const FILE_HEADER = /^\/\/ ([\w.-]+\.ts)$/;

function splitFiles(source: string): Record<string, string> | undefined {
  const files: Record<string, string> = {};
  let current: string | undefined;
  for (const line of source.split('\n')) {
    const header = FILE_HEADER.exec(line);
    if (header) {
      current = header[1];
      files[current] = '';
    } else if (current !== undefined) {
      files[current] += `${line}\n`;
    } else if (line.trim() !== '') {
      return undefined;
    }
  }
  const names = Object.keys(files);
  if (names.length < 2) return undefined;
  for (const name of names) files[name] = `${files[name].trimEnd()}\n`;
  return files;
}

function shaderBlocks(): Block[] {
  const blocks: Block[] = [];
  for (const { file, text } of skillFiles()) {
    const fence = /(?:<!-- expect: (TS\d{4}) -->\n\n?)?```ts\n([\s\S]*?)\n```/g;
    for (const match of text.matchAll(fence)) {
      const files = splitFiles(match[2]) ?? { 'skill-example.shade.ts': `${match[2]}\n` };
      const sources = Object.values(files);
      for (const source of sources) {
        if (/^['"]use typeshade['"];?$/.test(source.split('\n')[0])) {
          expect(source.split('\n')[0], `${file}: a rewritten directive`).toMatch(
            /^"use typeshade";?$/,
          );
        }
      }
      if (!sources.every((source) => source.startsWith('"use typeshade"'))) continue;
      const line = text.slice(0, match.index).split('\n').length;
      const names = Object.keys(files);
      blocks.push({
        where: `${file}:${line}`,
        files,
        entry: names[names.length - 1],
        expect: match[1],
      });
    }
  }
  return blocks;
}

describe('the skill', () => {
  const blocks = shaderBlocks();

  it('has shader examples to check, one of them a program of two files', () => {
    expect(blocks.length).toBeGreaterThanOrEqual(15);
    expect(blocks.some((block) => Object.keys(block.files).length > 1)).toBe(true);
  });

  it.each(blocks.map((b) => [b.where, b] as const))('%s compiles as the skill says', (_, block) => {
    const { diagnostics } = compile(block.files[block.entry], {
      fileName: block.entry,
      readDocument: (fileName) => block.files[fileName],
    });
    const shown = diagnostics.map(
      (d) => `${d.fileName}:${d.line}:${d.character} ${d.category} ${d.code} ${d.message}`,
    );
    if (block.expect === undefined) {
      expect(shown).toEqual([]);
    } else {
      const errors = diagnostics.filter((d) => d.category === 'error');
      expect(errors.length, shown.join('\n')).toBeGreaterThan(0);
      expect(errors.map((d) => d.code)).toEqual(errors.map(() => block.expect));
    }
  });

  it('names no command that the CLI no longer has', () => {
    for (const { file, text } of skillFiles()) {
      expect([file, /\btshc\b/i.test(text)]).toEqual([file, false]);
    }
  });

  it('keeps to the portable Agent Skills frontmatter', () => {
    const text = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
    const fields = Object.fromEntries(
      front
        .split('\n')
        .map((line) => [
          line.slice(0, line.indexOf(':')),
          line.slice(line.indexOf(':') + 1).trim(),
        ]),
    );
    expect(Object.keys(fields).sort()).toEqual(['description', 'name']);
    expect(fields.name).toBe('typeshade');
    expect(fields.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(fields.description.length).toBeGreaterThan(100);
    expect(fields.description.length).toBeLessThanOrEqual(1024);
    expect(text.split('\n').length).toBeLessThan(500);
  });

  it('links only to files it has', () => {
    for (const { file, text } of skillFiles()) {
      for (const [, target] of text.matchAll(/\]\(((?:references\/)?[\w-]+\.md)\)/g)) {
        const base = file.includes('/') ? join(SKILL, file, '..') : SKILL;
        expect(existsSync(join(base, target)), `${file} links to ${target}`).toBe(true);
      }
    }
  });

  it("translates GLSL and HLSL names exactly as the server's docs tool does", () => {
    const text = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
    const table = text.split('<!-- names: foreign to typeshade -->\n')[1]?.split('\n\n')[0] ?? '';
    const rows = table.split('\n').filter((row) => row.startsWith('| `'));
    expect(rows.length).toBeGreaterThan(10);
    const vocabulary = new Vocabulary();
    for (const row of rows) {
      const [foreign, target] = row.split('|').slice(1, 3);
      const want = /`([^`]+)`/.exec(target)?.[1] ?? '';
      const name = want.replace(/^builtin<"(.*)">$/, '$1').replace(/\(\)$/, '');
      expect(vocabulary.has(want), `${want} is not a TypeShade name`).toBe(true);
      for (const [, source] of foreign.matchAll(/`([^`]+)`/g)) {
        const key = source.replace(/\(\)$/, '');
        expect(FOREIGN_NAMES[key]?.name, `${key} in SKILL.md and in FOREIGN_NAMES`).toBe(name);
      }
    }
  });

  it('lists every diagnostic code the compiler has, by its own name', () => {
    const compiler = Object.entries(TS_CODES).map(([name, code]) => `${code} ${name}`);
    const text = readFileSync(join(SKILL, 'references/diagnostics.md'), 'utf8');
    const listed = [...text.matchAll(/^\| (TS8\d{3}) \| (\w+) +\|/gm)].map(
      ([, code, name]) => `${code} ${name}`,
    );
    expect(listed.sort()).toEqual(compiler.sort());
  });
});

describe('the plugin', () => {
  const read = (path: string): Record<string, unknown> =>
    JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;

  it('is the plugin named typeshade', () => {
    expect(read(join(PLUGIN, '.claude-plugin/plugin.json')).name).toBe('typeshade');
  });

  it('starts this package as its MCP server', () => {
    const { mcpServers } = read(join(PLUGIN, '.mcp.json')) as {
      mcpServers: Record<string, { command: string; args: string[] }>;
    };
    const ownName = (read(join(PLUGIN, 'package.json')) as { name: string }).name;
    expect(mcpServers.typeshade.command).toBe('npx');
    expect(mcpServers.typeshade.args).toEqual(['-y', ownName]);
  });
});
