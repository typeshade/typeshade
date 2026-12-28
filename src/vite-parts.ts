// Implements: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { isShaderModulePath } from './compiler/ts/host-face.js';
import { builtinFs } from './vite-cache-key.js';
import { runtimeImports } from './vite-parts/device.js';
import { reachOfParts, type ParsedModule, type PartImport } from './vite-parts/reach.js';
import {
  loadedShaders,
  resolveLoaded,
  TAKES_LOAD_FORM,
  type LoadedShaders,
  type LoadFormContext,
  type ResolveOptions,
} from './vite-load-form.js';

export const PART_IMPORT = '\0typeshade-part:';
const PART_MODULE = '\0typeshade-part-module:';

const PARTS = ['arrays', 'fuse', 'indirect', 'mipmaps', 'texture-write'] as const;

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
const REGISTRY = /^runtime\/parts\.[cm]?[jt]s$/;
const OTHER_REGISTRY =
  /\/node_modules\/typeshade\/(?:src|dist\/src|dist)\/runtime\/parts\.[cm]?[jt]s$/;

const isHostCode = (path: string, own: string | undefined): boolean =>
  isShaderModulePath(path) || (own !== undefined && HOST_FACE.test(own));

const pathOf = (id: string): string => id.split('?')[0]!.replace(/\\/g, '/');

const ownPathOf = (directory: string, path: string): string | undefined =>
  path.startsWith(directory) ? path.slice(directory.length) : undefined;

const importerTag = (id: string): string => {
  let hash = 0x811c9dc5;
  for (let at = 0; at < id.length; at++)
    hash = Math.imul(hash ^ id.charCodeAt(at), 0x01000193) >>> 0;
  return hash.toString(36);
};

const isForeign = (directory: string, id: string): boolean => {
  const path = pathOf(id);
  return (
    ownPathOf(directory, path) === undefined && (COMMONJS_PROXY.test(id) || OTHER_COPY.test(path))
  );
};

const takesImports = (directory: string, id: string): boolean => {
  const path = pathOf(id);
  const own = ownPathOf(directory, path);
  return (
    !id.startsWith(PART_IMPORT) &&
    !isForeign(directory, id) &&
    (own === undefined || isHostCode(path, own))
  );
};

export function withParts(
  directory: string,
  id: string,
  code: string,
  device = false,
): string | undefined {
  const path = pathOf(id);
  const own = ownPathOf(directory, path);
  if (own !== undefined && ALL_PARTS.test(own)) return 'export {};\n';
  if (!takesImports(directory, id)) return undefined;
  const triggers = isHostCode(path, own) ? KERNEL_TRIGGERS : TRIGGERS;
  const words = new Set(triggers.filter(([, trigger]) => trigger.test(code)).map(([part]) => part));
  const tag = importerTag(id);
  const imports = PARTS.filter((part) => device || words.has(part)).map((part) => {
    const kind = `${words.has(part) ? 'w' : ''}${device ? 'd' : ''}`;
    return `import ${JSON.stringify(`${PART_IMPORT}${tag}:${kind}:${part}`)};`;
  });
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

interface GraphContext {
  getModuleInfo(
    id: string,
  ): { moduleSideEffects: boolean | 'no-treeshake'; readonly isEntry: boolean } | null;
}

const partOf = (id: string): string => id.slice(id.lastIndexOf(':') + 1);

function partImport(id: string): PartImport | undefined {
  if (!id.startsWith(PART_IMPORT)) return undefined;
  const [, kind, part] = id.slice(PART_IMPORT.length).split(':') as [string, string, string];
  return { part, word: kind.includes('w'), device: kind.includes('d') };
}

const isPackageModule = (directory: string, id: string): boolean => {
  const path = pathOf(id);
  return (
    !id.startsWith('\0') && (ownPathOf(directory, path) !== undefined || OTHER_COPY.test(path))
  );
};

async function givesDevice(
  context: LoadFormContext,
  directory: string,
  code: string,
  id: string,
): Promise<boolean> {
  const { runtime, passedOn } = runtimeImports(context, code, pathOf(id), (path) =>
    isPackageModule(directory, path),
  );
  if (!runtime) return false;
  for (const source of passedOn) {
    const resolved = await context.resolve(source, id);
    if (resolved !== null && !resolved.external && isPackageModule(directory, resolved.id))
      return false;
  }
  return true;
}

export function partsPlugin(directory: string, url: string, oneFile: boolean) {
  const extension = extensionOf(url);
  const loadedBy = new Map<string, LoadedShaders>();
  const reach = reachOfParts({
    isRegistry: (id) => {
      const path = pathOf(id);
      return REGISTRY.test(ownPathOf(directory, path) ?? '') || OTHER_REGISTRY.test(path);
    },
    isPackage: (id) => isPackageModule(directory, id),
    partImport,
  });
  return {
    name: 'typeshade:parts',
    moduleParsed(this: GraphContext, module: ParsedModule): void {
      reach.parsed(module, {
        isEntry: (id) => this.getModuleInfo(id)?.isEntry === true,
        keep: (id, keep) => {
          const info = this.getModuleInfo(id);
          if (info !== null) info.moduleSideEffects = keep;
        },
      });
    },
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
        const own = partImport(source);
        if (own !== undefined) return { id: source, moduleSideEffects: own.word };
        if (source.startsWith(PART_MODULE))
          return {
            id: `${directory}runtime/parts/${partOf(source)}${extension}`,
            moduleSideEffects: false,
          };
        const loaded = importer === undefined ? undefined : loadedBy.get(importer);
        return loaded === undefined || importer === undefined || source.startsWith('\0')
          ? null
          : resolveLoaded(this, loaded, source, importer, options);
      },
    },
    load: {
      order: 'pre' as const,
      handler(id: string) {
        reach.loading(id);
        if (!id.startsWith(PART_IMPORT)) return null;
        const part = JSON.stringify(PART_MODULE + partOf(id));
        return { code: `import { install } from ${part};\ninstall();\n`, map: { mappings: '' } };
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
        const path = pathOf(id);
        const generated = isHostCode(path, ownPathOf(directory, path));
        let device = takesImports(directory, id) && (await givesDevice(this, directory, code, id));
        if (generated || device) {
          const runtime = await this.resolve('typeshade/runtime/internal', id);
          if (runtime?.external && generated) return null;
          device &&= !runtime?.external;
        }
        const added = withParts(directory, id, code, device);
        return added === undefined ? null : { code: added, map: null };
      },
    },
  };
}
