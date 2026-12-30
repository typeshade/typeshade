import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'bun:test';
import { nodeFileSystem } from '../../../packages/mcp/src/node-file-system.js';
import { runCli, type CliHost } from '../../cli/run.js';
import { ToolError } from '../errors.js';
import { BROKEN, CLEAN, PLAIN } from '../fixtures.js';
import { testProject, type TestProject } from '../test-project.js';
import { TypeshadeTools } from '../tools.js';
import { Workspace } from '../workspace.js';

const projects: TestProject[] = [];

function setup(files: Readonly<Record<string, string>>): { root: string; tools: TypeshadeTools } {
  const project = testProject(files);
  projects.push(project);
  const { root } = project;
  return { root, tools: new TypeshadeTools(new Workspace(nodeFileSystem, [root])) };
}

afterEach(() => {
  for (const project of projects.splice(0)) project.cleanup();
});

function textOfTheCommand(root: string, file: string): string {
  let out = '';
  const host = {
    cwd: root,
    readFile: (path: string) => nodeFileSystem.readFile(path),
    kind: (path: string) => nodeFileSystem.kind(path),
    list: () => [],
    stdout: (text: string) => (out += text),
    stderr: (text: string) => (out += text),
  } as unknown as CliHost;
  runCli(['explain', join(root, file)], host, { version: '' });
  return out.trimEnd();
}

const TWO = `"use typeshade";
function wave(x: f32): f32 {
  let sum = 0.;
  for (let i = 0; i < 20; i++) { sum += sin(x * f32(i)); }
  return sum;
}
@fragment
export function red(at: builtin<"position">): vec4 { return vec4(wave(at.x), 0., 0., 1.); }
@fragment
export function blue(at: builtin<"position">): vec4 { return vec4(0., 0., wave(at.y), 1.); }
`;

const TYPESCRIPT_ONLY = `${CLEAN}
export type T = Array<f32, f32>;
`;

describe('explain', () => {
  it('gives the text of the command', () => {
    const { root, tools } = setup({ 'a.shade.ts': CLEAN });
    const text = tools.explain({ file: 'a.shade.ts' });
    expect(text).toBe(textOfTheCommand(root, 'a.shade.ts'));
    expect(text).toContain('fs, @fragment, line 12');
  });

  it('reports each entry of a file, with no warning about the choice of one', () => {
    const { tools } = setup({ 'two.shade.ts': TWO });
    const text = tools.explain({ file: 'two.shade.ts' });
    expect(text).toContain('red, @fragment, line 8');
    expect(text).toContain('blue, @fragment, line 10');
    expect(text).not.toContain('TS8015');
    expect(text).not.toContain('warning');
  });

  it('names every function of a large shader, also the one that runs most', () => {
    const file = fileURLToPath(
      new URL(
        '../../../examples/gallery/capsule-corp-namek-class/capsule-corp-namek-class.shade.ts',
        import.meta.url,
      ),
    );
    const { tools } = setup({ 'large.shade.ts': readFileSync(file, 'utf8') });
    const text = tools.explain({ file: 'large.shade.ts' });
    expect(text).toMatch(/Noise\.hash12 +168 +7790 /);
    const rows = text.split('one run, by branch')[1]!.split('\n\n')[0]!;
    expect(rows).toMatch(
      /\n {2}and 23 more branches.*; the command "typeshade explain --format json" gives all$/,
    );
  });

  it('takes source text, and imports from the root', () => {
    const { tools } = setup({ 'a.shade.ts': CLEAN });
    const text = tools.explain({
      source: `"use typeshade";
import { tint } from './a.shade';
@fragment
export function main(): vec4 { return vec4(tint(1.)); }
`,
    });
    expect(text).toStartWith('<source>\n\nmain, @fragment, line 4\n');
    expect(text).toContain(' of a.shade.ts');
  });

  it('gives the errors and no report, also for an error that only TypeScript finds', () => {
    const { tools } = setup({ 'broken.shade.ts': BROKEN, 'type.shade.ts': TYPESCRIPT_ONLY });
    const compiler = tools.explain({ file: 'broken.shade.ts' });
    expect(compiler).toStartWith('No report: the shader has errors.\n\nbroken.shade.ts: ');
    expect(compiler).toContain('error TS8004 [typeshade] broken.shade.ts:5:13');
    const typescript = tools.explain({ file: 'type.shade.ts' });
    expect(typescript).toStartWith('No report: the shader has errors.');
    expect(typescript).toContain('error TS2314 [typescript] type.shade.ts');
    expect(`${compiler}${typescript}`).not.toContain('at most in one run');
  });

  it('names the imported file that holds the error', () => {
    const { tools } = setup({
      'broken.shade.ts': BROKEN,
      'main.shade.ts': `"use typeshade";
import { fs } from './broken.shade';
export function twice(): f32 { return fs() * 2.; }
`,
    });
    expect(tools.explain({ file: 'main.shade.ts' })).toContain(
      'error TS8004 [typeshade] broken.shade.ts:5:13',
    );
  });

  it('gives the whole path of a file that has the name of another in a second root', () => {
    const lib = `"use typeshade";
export function lib(x: f32): f32 { return x * 3.; }
`;
    const { root } = setup({
      'one/same.shade.ts': lib,
      'two/same.shade.ts': `"use typeshade";
import { lib } from '../one/same.shade';
@fragment
export function main(): vec4 { return vec4(lib(1.)); }
`,
    });
    const tools = new TypeshadeTools(
      new Workspace(nodeFileSystem, [join(root, 'one'), join(root, 'two')]),
    );
    const text = tools.explain({ file: join(root, 'two/same.shade.ts') });
    expect(text).toStartWith('same.shade.ts\n\nmain, @fragment, line 4\n');
    expect(text).toMatch(/lib +2 of \S+one\/same\.shade\.ts/);
  });

  it('sees an edit of the file between two calls', () => {
    const { root, tools } = setup({ 'two.shade.ts': TWO });
    expect(tools.explain({ file: 'two.shade.ts' })).toMatch(/line 4 +20 +20 /);
    writeFileSync(join(root, 'two.shade.ts'), TWO.replace('i < 20', 'i < 30'));
    expect(tools.explain({ file: 'two.shade.ts' })).toMatch(/line 4 +30 +30 /);
  });

  it('refuses a directory and both inputs, and says when a file is no shader', () => {
    const { tools } = setup({ 'a.shade.ts': CLEAN, 'plain.ts': PLAIN });
    expect(() => tools.explain({ file: '.' })).toThrow(ToolError);
    expect(() => tools.explain({ file: 'a.shade.ts', source: CLEAN })).toThrow(ToolError);
    expect(tools.explain({ file: 'plain.ts' })).toContain('has no "use typeshade" directive');
  });
});
