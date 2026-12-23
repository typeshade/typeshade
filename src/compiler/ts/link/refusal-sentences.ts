import { beginsWithDirective } from './module-syntax.js';
import type { PlainLibrary } from './plain/library.js';
import { suggestedFile } from './suggested-file.js';
import { resolveRelativeSpecifier } from '../specifier.js';
import type { ReadDocument, Resolution } from '../specifier.js';

function suggestedModule(
  resolution: Extract<Resolution, { kind: 'no-main' }>,
  read: ReadDocument | undefined,
): string | undefined {
  const candidates = [
    ...(resolution.main === undefined ? [] : [resolution.main]),
    'index.shade.ts',
    'src/index.shade.ts',
  ];
  for (const candidate of candidates) {
    const file = resolveRelativeSpecifier(
      `${resolution.root}package.json`,
      `./${candidate.replace(/^\.\//, '')}`,
    );
    if (file === undefined || !file.startsWith(resolution.root)) continue;
    const text = read?.(file);
    if (text !== undefined && beginsWithDirective(file, text)) {
      return `${resolution.name}/${file.slice(resolution.root.length)}`;
    }
  }
  return undefined;
}

export function refusalSentence(
  specifier: string,
  resolution: Exclude<Resolution, { kind: 'file' }>,
  read: ReadDocument | undefined,
): string {
  switch (resolution.kind) {
    case 'import-map':
      return (
        `"${specifier}" names a package's own import map, which a shader module does not ` +
        `read. Import the file by a relative path.`
      );
    case 'not-a-name':
      return (
        `"${specifier}" is not a relative path or a package name. A shader module imports a ` +
        `file of its program by a relative path, such as "${suggestedFile(specifier)}", or a ` +
        `package by its name.`
      );
    case 'no-package':
      return read === undefined
        ? `"${specifier}" was not read: this compile has no readDocument. Pass compile() a ` +
            `readDocument that returns the file's text.`
        : `Cannot find the package "${resolution.name}" (looked in node_modules from "${resolution.from}" up).`;
    case 'not-exported':
      return (
        `"${resolution.name}" does not export "${resolution.subpath}": its package.json "exports" names no ` +
        `module for it.`
      );
    case 'no-main': {
      const example = suggestedModule(resolution, read);
      return (
        `"${resolution.name}" has no module to import by its name alone: its package.json has no ` +
        `"exports". ` +
        (example === undefined
          ? `Import one of its files by its path in the package, "${resolution.name}/<path>".`
          : `Import one of its files, such as "${example}".`)
      );
    }
  }
}

export function defaultImportSentence(
  from: string,
  specifier: string,
  library: PlainLibrary,
): string {
  const target = library.resolve(from, specifier);
  const file = target === undefined ? undefined : library.load(target);
  if (file === undefined || file === 'shader') {
    return (
      `A shader module has no default export. Import the names you use: ` +
      `import { name } from "${specifier}".`
    );
  }
  const form = file.exports.has('default') ? 'default as D' : 'name';
  return (
    `"${specifier}" is a plain TypeScript file, and a default import of one is not supported. ` +
    `Import it by name: import { ${form} } from "${specifier}".`
  );
}
