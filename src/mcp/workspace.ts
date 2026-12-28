import { ToolError } from './errors.js';
import type { McpFileSystem } from './file-system.js';

const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git']);

const SCAN_LIMIT = 5000;

export class Workspace {
  private current: readonly string[];

  constructor(
    readonly files: McpFileSystem,
    roots: readonly string[],
  ) {
    if (roots.length === 0) throw new Error('at least one root is required');
    this.current = roots.map((root) => {
      const canonical = files.realPath(root);
      if (files.kind(canonical) !== 'directory')
        throw new Error(`root is not a directory: ${root}`);
      return canonical;
    });
  }

  get roots(): readonly string[] {
    return this.current;
  }

  adopt(roots: readonly string[]): boolean {
    const usable: string[] = [];
    for (const root of roots) {
      try {
        const canonical = this.files.realPath(root);
        if (this.isDirectory(canonical) && !usable.includes(canonical)) usable.push(canonical);
      } catch {
        continue;
      }
    }
    if (usable.length === 0) return false;
    this.current = usable;
    return true;
  }

  resolve(file: string): string {
    const requested = this.files.paths.resolve(this.roots[0]!, file);
    let canonical: string;
    try {
      canonical = this.files.realPath(requested);
    } catch {
      throw new ToolError(`No such file or directory: ${this.display(requested)}`);
    }
    if (!this.contains(canonical)) {
      throw new ToolError(
        `${file} is outside the workspace. The server reads only under ${this.roots.join(', ')}; ` +
          'start it with --root to widen that.',
      );
    }
    return canonical;
  }

  read(path: string): string | undefined {
    try {
      const canonical = this.files.realPath(path);
      if (!this.contains(canonical) || this.files.kind(canonical) !== 'file') return undefined;
      return this.files.readFile(canonical);
    } catch {
      return undefined;
    }
  }

  isDirectory(path: string): boolean {
    return this.files.kind(path) === 'directory';
  }

  listTypeScriptFiles(directory: string): { files: string[]; truncated: boolean } {
    const files: string[] = [];
    let truncated = false;
    const walk = (dir: string): void => {
      const entries = [...this.files.list(dir)];
      entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const entry of entries) {
        if (files.length >= SCAN_LIMIT) {
          truncated = true;
          return;
        }
        const path = this.files.paths.join(dir, entry.name);
        if (entry.kind === 'directory') {
          if (!SKIPPED_DIRECTORIES.has(entry.name) && !entry.name.startsWith('.')) walk(path);
        } else if (
          entry.kind === 'file' &&
          entry.name.endsWith('.ts') &&
          !entry.name.endsWith('.d.ts')
        ) {
          files.push(path);
        }
      }
    };
    walk(directory);
    return { files, truncated };
  }

  uri(path: string): string {
    return this.files.paths.sep === '\\' ? path.replace(/\\/g, '/') : path;
  }

  inlineUri(ordinal?: number): string {
    const suffix = ordinal === undefined ? '' : `-${ordinal}`;
    return `${this.uri(this.roots[0]!)}/typeshade-inline${suffix}.shade.ts`;
  }

  display(path: string): string {
    const native = this.files.paths.sep === '\\' ? path.replace(/\//g, '\\') : path;
    for (const root of this.roots) {
      const rel = this.files.paths.relative(root, native);
      if (rel === '') return '.';
      if (this.isInside(rel)) return this.uri(rel);
    }
    return this.uri(native);
  }

  private contains(canonical: string): boolean {
    return this.roots.some((root) => {
      const rel = this.files.paths.relative(root, canonical);
      return rel === '' || this.isInside(rel);
    });
  }

  private isInside(rel: string): boolean {
    return !this.files.paths.isAbsolute(rel) && rel.split(this.files.paths.sep)[0] !== '..';
  }
}
