// Implements: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { isShaderModulePath } from './compiler/ts/host-face.js';
import { builtinFs } from './vite-cache-key.js';
import {
  loadedShaders,
  resolveLoaded,
  TAKES_LOAD_FORM,
  type LoadedShaders,
  type LoadFormContext,
  type ResolveOptions,
} from './vite-load-form.js';

const SPECIFIER = '\0typeshade-part:';

const KERNEL_CALL = /\bcall(?:Made)?Kernel\b/;

const TRIGGERS: readonly (readonly [string, RegExp])[] = [
  ['arrays', /\b(?:array|arrayAs|callKernel|callMadeKernel)\b/],
  ['fuse', /\bfuse\b/],
  ['indirect', /\bindirect\b/],
  ['mipmaps', /\bgenerateMipmaps\b/],
  ['texture-write', /\bwrite\b/],
];

const KERNEL_TRIGGERS: typeof TRIGGERS = [['arrays', KERNEL_CALL]];

const HOST_FACE = /^(?:[\w-]+\/)*face(?:\.gl)?\.[cm]?[jt]s$/;
const ALL_PARTS = /^runtime\/parts\/all\.[cm]?[jt]s$/;
const OTHER_COPY = /\/node_modules\/typeshade\/(?:src|dist)\//;
const COMMONJS_PROXY = /^\0commonjs|\?commonjs-/;

const isHostCode = (path: string, own: string | undefined): boolean =>
  isShaderModulePath(path) || (own !== undefined && HOST_FACE.test(own));

const pathOf = (id: string): string => id.split('?')[0]!.replace(/\\/g, '/');

const ownPathOf = (directory: string, path: string): string | undefined =>
  path.startsWith(directory) ? path.slice(directory.length) : undefined;

export function withParts(directory: string, id: string, code: string): string | undefined {
  const path = pathOf(id);
  const own = ownPathOf(directory, path);
  if (own !== undefined && ALL_PARTS.test(own)) return 'export {};\n';
  if (own === undefined && (COMMONJS_PROXY.test(id) || OTHER_COPY.test(path))) return undefined;
  const generated = isHostCode(path, own);
  if (own !== undefined && !generated) return undefined;
  const imports = (generated ? KERNEL_TRIGGERS : TRIGGERS)
    .filter(([, trigger]) => trigger.test(code))
    .map(([part]) => `import ${JSON.stringify(SPECIFIER + part)};`);
  return imports.length === 0 ? undefined : `${code}\n${imports.join('')}\n`;
}

const extensionOf = (url: string): string => /\.[cm]?[jt]s$/.exec(url)?.[0] ?? '.js';

export const shipsParts = (directory: string, url: string): boolean =>
  builtinFs()?.existsSync(`${directory}runtime/parts/all${extensionOf(url)}`) === true;

const RUNTIME_INTERNAL = /^runtime-internal\.[cm]?[jt]s$/;

const isHostFile = (directory: string, id: string): boolean => {
  const path = pathOf(id);
  return (
    ownPathOf(directory, path) === undefined &&
    !isShaderModulePath(path) &&
    !COMMONJS_PROXY.test(id) &&
    !OTHER_COPY.test(path)
  );
};

async function loadFormTaken(
  context: LoadFormContext,
  directory: string,
  importer: string,
): Promise<string | null> {
  const runtime = await context.resolve('typeshade/runtime/internal', importer);
  const own = runtime?.external ? undefined : ownPathOf(directory, pathOf(runtime?.id ?? ''));
  return own !== undefined && RUNTIME_INTERNAL.test(own) ? TAKES_LOAD_FORM : null;
}

export function partsPlugin(directory: string, url: string, oneFile: boolean) {
  const extension = extensionOf(url);
  const loadedBy = new Map<string, LoadedShaders>();
  return {
    name: 'typeshade:parts',
    resolveId: {
      order: 'pre' as const,
      handler(
        this: LoadFormContext,
        source: string,
        importer: string | undefined,
        options?: ResolveOptions,
      ) {
        if (source === TAKES_LOAD_FORM)
          return oneFile || importer === undefined
            ? null
            : loadFormTaken(this, directory, importer);
        if (source.startsWith(SPECIFIER))
          return {
            id: `${directory}runtime/parts/${source.slice(SPECIFIER.length)}${extension}`,
            moduleSideEffects: true,
          };
        const loaded = importer === undefined ? undefined : loadedBy.get(importer);
        return loaded === undefined || importer === undefined || source.startsWith('\0')
          ? null
          : resolveLoaded(this, loaded, source, importer, options);
      },
    },
    transform: {
      order: 'post' as const,
      async handler(this: LoadFormContext, code: string, id: string) {
        loadedBy.delete(id);
        if (isHostFile(directory, id)) {
          const loaded = await loadedShaders(this, (p) => ownPathOf(directory, p), code, id);
          if (loaded.size > 0) loadedBy.set(id, loaded);
        }
        const added = withParts(directory, id, code);
        if (added === undefined) return null;
        const path = pathOf(id);
        if (isHostCode(path, ownPathOf(directory, path))) {
          const runtime = await this.resolve('typeshade/runtime/internal', id);
          if (runtime?.external) return null;
        }
        return { code: added, map: null };
      },
    },
  };
}
