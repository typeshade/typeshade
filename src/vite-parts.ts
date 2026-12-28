// Implements: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { isShaderModulePath } from './compiler/ts/host-face.js';
import { builtinFs } from './vite-cache-key.js';

const SPECIFIER = '\0typeshade-part:';

const TRIGGERS: readonly (readonly [string, RegExp])[] = [
  ['arrays', /\b(?:array|arrayAs)\b/],
  ['fuse', /\bfuse\b/],
  ['indirect', /\bindirect\b/],
  ['mipmaps', /\bgenerateMipmaps\b/],
  ['texture-write', /\bwrite\b/],
];

const ALL_PARTS = /^runtime\/parts\/all\.[cm]?[jt]s$/;
const OTHER_COPY = /\/node_modules\/typeshade\/(?:src|dist)\//;
const COMMONJS_PROXY = /^\0commonjs|\?commonjs-/;

export function withParts(directory: string, id: string, code: string): string | undefined {
  const path = id.split('?')[0]!.replace(/\\/g, '/');
  if (path.startsWith(directory))
    return ALL_PARTS.test(path.slice(directory.length)) ? 'export {};\n' : undefined;
  if (COMMONJS_PROXY.test(id) || OTHER_COPY.test(path) || isShaderModulePath(path))
    return undefined;
  const imports = TRIGGERS.filter(([, trigger]) => trigger.test(code)).map(
    ([part]) => `import ${JSON.stringify(SPECIFIER + part)};`,
  );
  return imports.length === 0 ? undefined : `${code}\n${imports.join('')}\n`;
}

const extensionOf = (url: string): string => /\.[cm]?[jt]s$/.exec(url)?.[0] ?? '.js';

export const shipsParts = (directory: string, url: string): boolean =>
  builtinFs()?.existsSync(`${directory}runtime/parts/all${extensionOf(url)}`) === true;

export function partsPlugin(directory: string, url: string) {
  const extension = extensionOf(url);
  return {
    name: 'typeshade:parts',
    resolveId(source: string) {
      return source.startsWith(SPECIFIER)
        ? {
            id: `${directory}runtime/parts/${source.slice(SPECIFIER.length)}${extension}`,
            moduleSideEffects: true,
          }
        : null;
    },
    transform: {
      order: 'post' as const,
      handler(code: string, id: string) {
        const added = withParts(directory, id, code);
        return added === undefined ? null : { code: added, map: null };
      },
    },
  };
}
