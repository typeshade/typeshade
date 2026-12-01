// Implements: Rule 3.9 (docs/language-design.md; traced in reqs/).
export const normalizeSourcePath = (file: string): string => file.replace(/\\/g, '/');

export function isRelativeSpecifier(specifier: string): boolean {
  return specifier.startsWith('./') || specifier.startsWith('../');
}

export function resolveRelativeSpecifier(fromFile: string, specifier: string): string | undefined {
  if (!isRelativeSpecifier(specifier)) return undefined;
  fromFile = normalizeSourcePath(fromFile);
  const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/') + 1) : '';
  const rewritten = joinPath(dir, specifier).replace(/\.m?js$/, '.ts');
  return /\.[mc]?tsx?$/.test(rewritten) ? rewritten : `${rewritten}.ts`;
}

export type ReadDocument = (fileName: string) => string | undefined;

export type Resolution =
  | { readonly kind: 'file'; readonly file: string }
  /** A specifier that is neither relative nor a package name: an absolute path, a url, `node:`,
   *  a scope with no name, a subpath with `.` or `..` segments. */
  | { readonly kind: 'not-a-name' }
  /** `#name`, which names an entry of a package's own `imports` map. */
  | { readonly kind: 'import-map' }
  /** No `node_modules/<name>/package.json` from the importing file's directory up. `from` is
   *  that directory, as the file's name spells it. */
  | { readonly kind: 'no-package'; readonly name: string; readonly from: string }
  /** The package has `exports`, and it names no module for `subpath` (`.` for the name alone),
   *  maps it to `null`, or names a target that is not a file inside the package. */
  | { readonly kind: 'not-exported'; readonly name: string; readonly subpath: string }
  /** The name alone, of a package with no `exports`. `root` is its directory, `main` its
   *  `main` field, which the refusal may suggest a file from. */
  | {
      readonly kind: 'no-main';
      readonly name: string;
      readonly root: string;
      readonly main: string | undefined;
    };

export function resolveSpecifier(
  fromFile: string,
  specifier: string,
  read: ReadDocument | undefined,
): Resolution {
  if (isRelativeSpecifier(specifier)) {
    return { kind: 'file', file: resolveRelativeSpecifier(fromFile, specifier)! };
  }
  if (specifier.startsWith('#')) return { kind: 'import-map' };
  const parsed = parsePackageSpecifier(specifier);
  if (parsed === undefined) return { kind: 'not-a-name' };
  const { name, subpath } = parsed;
  const found = findPackage(fromFile, name, read);
  if (found === undefined) return { kind: 'no-package', name, from: directoryOf(fromFile) };
  const { root, manifest } = found;
  if (manifest.exports !== undefined && manifest.exports !== null) {
    const target = exportsTarget(manifest.exports, subpath);
    if (typeof target !== 'string') return { kind: 'not-exported', name, subpath };
    return { kind: 'file', file: `${root}${target.slice(2)}` };
  }
  if (subpath === '.') {
    const main = typeof manifest.main === 'string' ? manifest.main : undefined;
    return { kind: 'no-main', name, root, main };
  }
  return { kind: 'file', file: resolveRelativeSpecifier(`${root}package.json`, subpath)! };
}

export function resolveSpecifierFile(
  fromFile: string,
  specifier: string,
  read: ReadDocument | undefined,
): string | undefined {
  const resolution = resolveSpecifier(fromFile, specifier, read);
  return resolution.kind === 'file' ? resolution.file : undefined;
}

export interface PackageOfFile {
  readonly name: string;
  readonly version: string | undefined;
  readonly root: string;
  readonly path: string;
}

export function packageOf(file: string, read: ReadDocument | undefined): PackageOfFile | undefined {
  file = normalizeSourcePath(file);
  const marker = '/node_modules/';
  const at = file.lastIndexOf(marker);
  const start = at >= 0 ? at + marker.length : file.startsWith('node_modules/') ? 13 : -1;
  if (start < 0) return undefined;
  const segments = file.slice(start).split('/');
  const scoped = segments[0]!.startsWith('@');
  const nameSegments = scoped ? 2 : 1;
  if (segments.length <= nameSegments || segments[0]!.startsWith('.')) return undefined;
  const dirName = segments.slice(0, nameSegments).join('/');
  const root = `${file.slice(0, start)}${dirName}/`;
  const text = read?.(`${root}package.json`);
  const manifest = text === undefined ? {} : parseManifest(text);
  return {
    name: typeof manifest.name === 'string' && manifest.name !== '' ? manifest.name : dirName,
    version: typeof manifest.version === 'string' ? manifest.version : undefined,
    root,
    path: file.slice(root.length),
  };
}

export function packageKey(pkg: PackageOfFile): string | undefined {
  return pkg.version === undefined ? undefined : `${pkg.name}@${pkg.version}/${pkg.path}`;
}

interface Manifest {
  readonly name?: unknown;
  readonly version?: unknown;
  readonly main?: unknown;
  readonly exports?: unknown;
}

function parseManifest(text: string): Manifest {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : {};
  } catch {
    return {};
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parsePackageSpecifier(
  specifier: string,
): { readonly name: string; readonly subpath: string } | undefined {
  if (specifier.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(specifier)) return undefined;
  let end = specifier.indexOf('/');
  if (specifier.startsWith('@')) {
    if (end <= 1) return undefined;
    end = specifier.indexOf('/', end + 1);
  }
  const name = end === -1 ? specifier : specifier.slice(0, end);
  if (name === '' || name.endsWith('/') || name.startsWith('.') || /[\\%]/.test(name)) {
    return undefined;
  }
  const rest = specifier.slice(name.length);
  if (rest !== '' && hasInvalidSegment(rest.slice(1))) return undefined;
  return { name, subpath: `.${rest}` };
}

function hasInvalidSegment(path: string): boolean {
  return path.split(/[\\/]/).some((raw) => {
    let segment = raw;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      // A malformed escape is a name like any other.
    }
    segment = segment.toLowerCase();
    return segment === '' || segment === '.' || segment === '..' || segment === 'node_modules';
  });
}

function directoryOf(fileName: string): string {
  fileName = normalizeSourcePath(fileName);
  const slash = fileName.lastIndexOf('/');
  if (slash < 0) return '.';
  const dir = fileName.slice(0, slash + 1);
  return dir === '/' || dir.endsWith('//') ? dir : dir.slice(0, -1);
}

function findPackage(
  fromFile: string,
  name: string,
  read: ReadDocument | undefined,
): { readonly root: string; readonly manifest: Manifest } | undefined {
  if (read === undefined) return undefined;
  for (const dir of ancestorsOf(fromFile)) {
    const root = `${dir}node_modules/${name}/`;
    const text = read(`${root}package.json`);
    if (text !== undefined) return { root, manifest: parseManifest(text) };
  }
  return undefined;
}

function ancestorsOf(fromFile: string): string[] {
  fromFile = normalizeSourcePath(fromFile);
  const scheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/{0,2}/.exec(fromFile);
  const prefix = scheme ? scheme[0] : '';
  const pathPart = fromFile.slice(prefix.length);
  const lead = pathPart.startsWith('/') ? '/' : '';
  const segments: string[] = [];
  for (const segment of pathPart.split('/').slice(0, -1)) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..' && segments.length > 0 && segments[segments.length - 1] !== '..') {
      segments.pop();
    } else {
      segments.push(segment);
    }
  }
  let fixed = 0;
  while (fixed < segments.length && segments[fixed] === '..') fixed++;
  const out: string[] = [];
  for (let n = segments.length; n >= fixed; n--) {
    if (n > fixed && segments[n - 1] === 'node_modules') continue;
    out.push(`${prefix}${lead}${segments.slice(0, n).join('/')}${n > 0 ? '/' : ''}`);
  }
  return out;
}

const CONDITIONS = ['typeshade', 'import', 'default'] as const;

const INVALID = Symbol('invalid target');

type Target = string | null | undefined | typeof INVALID;

function exportsTarget(exports: unknown, subpath: string): Target {
  if (isObject(exports)) {
    const keys = Object.keys(exports);
    const subpaths = keys.filter((k) => k.startsWith('.'));
    if (subpaths.length > 0 && subpaths.length !== keys.length) return INVALID;
    if (subpaths.length > 0) return subpathTarget(exports, subpath);
  }
  return subpath === '.' ? resolveTarget(exports, undefined) : undefined;
}

function subpathTarget(map: Record<string, unknown>, key: string): Target {
  if (Object.hasOwn(map, key) && !key.includes('*')) return resolveTarget(map[key], undefined);
  const patterns = Object.keys(map)
    .filter((k) => k.includes('*') && k.indexOf('*') === k.lastIndexOf('*'))
    .sort((a, b) => b.indexOf('*') - a.indexOf('*') || b.length - a.length);
  for (const pattern of patterns) {
    const star = pattern.indexOf('*');
    const base = pattern.slice(0, star);
    const trailer = pattern.slice(star + 1);
    if (!key.startsWith(base) || key === base) continue;
    if (trailer.length > 0 && !(key.endsWith(trailer) && key.length >= pattern.length)) continue;
    return resolveTarget(map[pattern], key.slice(base.length, key.length - trailer.length));
  }
  return undefined;
}

function resolveTarget(target: unknown, match: string | undefined): Target {
  if (typeof target === 'string') {
    if (!target.startsWith('./') || hasInvalidSegment(target.slice(2))) return INVALID;
    if (match === undefined) return target;
    if (hasInvalidSegment(match)) return INVALID;
    return target.replaceAll('*', match);
  }
  if (Array.isArray(target)) {
    let last: Target = undefined;
    for (const item of target) {
      const resolved = resolveTarget(item, match);
      if (resolved === undefined) continue;
      if (resolved === null || resolved === INVALID) {
        last = resolved;
        continue;
      }
      return resolved;
    }
    return target.length === 0 ? null : last;
  }
  if (target === null) return null;
  if (isObject(target)) {
    for (const condition of CONDITIONS) {
      if (!Object.hasOwn(target, condition)) continue;
      const resolved = resolveTarget(target[condition], match);
      if (resolved !== undefined) return resolved;
    }
    return undefined;
  }
  return INVALID;
}

function joinPath(dir: string, specifier: string): string {
  const scheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/{0,2}/.exec(dir);
  const prefix = scheme ? scheme[0] : '';
  const pathPart = dir.slice(prefix.length);
  const isAbsolute = pathPart.startsWith('/');
  const out: string[] = [];
  for (const seg of `${pathPart}${specifier}`.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return prefix + (isAbsolute ? '/' : '') + out.join('/');
}
