import { describe, expect, it } from 'bun:test';
import { win32 } from 'node:path';
import { ToolError } from './errors.js';
import type { McpEntry, McpFileSystem } from './file-system.js';
import { Workspace } from './workspace.js';

interface Disk {
  readonly files?: readonly string[];
  readonly links?: Readonly<Record<string, string>>;
  readonly devices?: readonly string[];
}

function memoryFileSystem({ files = [], links = {}, devices = [] }: Disk): McpFileSystem {
  const directories = new Set<string>();
  const addParents = (path: string): void => {
    for (let at = win32.dirname(path); !directories.has(at); at = win32.dirname(at)) {
      directories.add(at);
    }
  };
  for (const path of [...files, ...devices, ...Object.keys(links)]) addParents(path);
  const exists = (path: string): boolean =>
    directories.has(path) || files.includes(path) || devices.includes(path);
  const follow = (path: string): string => links[win32.resolve(path)] ?? win32.resolve(path);
  return {
    paths: win32,
    realPath: (path) => {
      const target = follow(path);
      if (!exists(target)) throw new Error(`ENOENT: ${path}`);
      return target;
    },
    kind: (path) => {
      const target = follow(path);
      if (directories.has(target)) return 'directory';
      return files.includes(target) ? 'file' : undefined;
    },
    readFile: (path) => (exists(follow(path)) ? `text of ${follow(path)}` : undefined),
    list: (directory) => {
      const entries = new Map<string, McpEntry['kind']>();
      const add = (path: string, kind: McpEntry['kind']): void => {
        if (path !== directory && win32.dirname(path) === directory) {
          entries.set(win32.basename(path), kind);
        }
      };
      for (const path of directories) add(path, 'directory');
      for (const path of files) add(path, 'file');
      for (const path of [...Object.keys(links), ...devices]) add(path, undefined);
      return [...entries].map(([name, kind]) => ({ name, kind }));
    },
    hash: (text) => text,
  };
}

const ROOT = 'C:\\work\\proj';

const workspaceOver = (disk: Disk, root = ROOT): Workspace =>
  new Workspace(memoryFileSystem(disk), [root]);

const inside = (path: string): string => `${ROOT}\\${path}`;

describe('the roots of a workspace on Windows paths', () => {
  it.each([
    ['another drive', 'D:\\secret\\a.ts'],
    ['a network share', '\\\\server\\share\\a.ts'],
    ['a sibling whose name starts with the root’s', 'C:\\work\\projX\\a.ts'],
    ['a parent', 'C:\\work\\a.ts'],
  ])('refuses a file on %s', (_, outside) => {
    const workspace = workspaceOver({ files: [inside('a.ts'), outside] });
    expect(() => workspace.resolve(outside)).toThrow(ToolError);
    expect(() => workspace.resolve(outside)).toThrow('is outside the workspace');
    expect(workspace.read(outside)).toBeUndefined();
  });

  it('keeps a directory whose name starts with two dots inside the root', () => {
    const workspace = workspaceOver({ files: [inside('..x\\a.ts')] });
    expect(workspace.resolve('..x\\a.ts')).toBe(inside('..x\\a.ts'));
    expect(workspace.display(inside('..x\\a.ts'))).toBe('..x/a.ts');
  });

  it('reads a file and nothing else', () => {
    const workspace = workspaceOver({
      files: [inside('src\\a.ts')],
      devices: [inside('src\\pipe.ts')],
    });
    expect(workspace.read(inside('src\\a.ts'))).toBe(`text of ${inside('src\\a.ts')}`);
    expect(workspace.read(inside('src\\pipe.ts'))).toBeUndefined();
    expect(workspace.read(inside('src'))).toBeUndefined();
    expect(workspace.read(inside('missing.ts'))).toBeUndefined();
  });

  it('spells a document uri with forward slashes', () => {
    const workspace = workspaceOver({ files: [inside('src\\a.ts')] });
    expect(workspace.uri(inside('src\\a.ts'))).toBe('C:/work/proj/src/a.ts');
    expect(workspace.inlineUri()).toBe('C:/work/proj/typeshade-inline.shade.ts');
    expect(workspace.inlineUri(2)).toBe('C:/work/proj/typeshade-inline-2.shade.ts');
  });
});

describe('a scan of a directory', () => {
  it('skips links, hidden directories, dependencies and declaration files', () => {
    const workspace = workspaceOver({
      files: [
        inside('a.ts'),
        inside('a.d.ts'),
        inside('.hidden\\b.ts'),
        inside('node_modules\\c.ts'),
        inside('.git\\d.ts'),
        inside('sub\\e.ts'),
        'D:\\secret\\f.ts',
      ],
      links: { [inside('link.ts')]: 'D:\\secret\\f.ts' },
    });
    expect(workspace.listTypeScriptFiles(ROOT)).toEqual({
      files: [inside('a.ts'), inside('sub\\e.ts')],
      truncated: false,
    });
  });

  it('stops at 5000 files and says so', () => {
    const files = Array.from({ length: 5001 }, (_, i) => inside(`f${i}.ts`));
    const scan = workspaceOver({ files }).listTypeScriptFiles(ROOT);
    expect(scan.files).toHaveLength(5000);
    expect(scan.truncated).toBe(true);
  });
});
