// Implements: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { isShaderModulePath } from './compiler/ts/host-face.js';
import { LOAD_FORM, LOAD_FORM_WITH_NAMES } from './vite-second-modules.js';
import { onlyLoaded, type Node } from './vite-load-form/uses.js';

export const TAKES_LOAD_FORM = '\0typeshade-takes-load-form';

const RUNTIME = /^runtime\.[cm]?[jt]s$/;
const KEEPS_EVERY_FIELD = /\bmanifest\b/;

export interface Resolved {
  readonly id: string;
  readonly external?: unknown;
}

export interface ResolveOptions {
  readonly attributes?: Readonly<Record<string, string>>;
  readonly skipSelf?: boolean;
}

export interface LoadFormContext {
  parse(code: string): unknown;
  resolve(source: string, importer: string, options?: ResolveOptions): Promise<Resolved | null>;
}

export async function takesLoadForm(context: unknown, id: string): Promise<boolean> {
  const { resolve } = (context ?? {}) as Partial<LoadFormContext>;
  const taken = await resolve?.call(context, TAKES_LOAD_FORM, id, { skipSelf: false });
  return taken != null && !taken.external;
}

const sourceOf = (node: Node): string | undefined => {
  const value = (node['source'] as Node | null | undefined)?.['value'];
  return typeof value === 'string' ? value : undefined;
};

const importedName = (specifier: Node): unknown => {
  if (specifier.type === 'ImportDefaultSpecifier') return 'default';
  const imported = specifier['imported'] as Node | undefined;
  return imported?.['name'] ?? imported?.['value'];
};

const localName = (specifier: Node): string => (specifier['local'] as Node)['name'] as string;

const specifiersOf = (node: Node): readonly Node[] => (node['specifiers'] ?? []) as readonly Node[];

const attributesOf = (node: Node): Record<string, string> =>
  Object.fromEntries(
    ((node['attributes'] ?? []) as readonly Node[]).map((attribute) => {
      const key = attribute['key'] as Node;
      return [key['name'] ?? key['value'], (attribute['value'] as Node)['value']];
    }),
  );

const slashed = (path: string): string => path.replace(/\\/g, '/');

export type LoadedShaders = ReadonlyMap<string, string>;

const NONE: LoadedShaders = new Map();

export async function loadedShaders(
  context: LoadFormContext,
  ownPathOf: (path: string) => string | undefined,
  code: string,
  id: string,
): Promise<LoadedShaders> {
  if (!/\.shade\b/.test(code) || KEEPS_EVERY_FIELD.test(code)) return NONE;
  let program: Node;
  try {
    program = context.parse(code) as Node;
  } catch {
    return NONE;
  }
  const runtimes = new Set<string>();
  const shaders = new Map<string, Node[]>();
  for (const node of program['body'] as readonly Node[]) {
    const source = sourceOf(node);
    if (source === undefined) continue;
    const resolved = await context.resolve(source, id, { attributes: attributesOf(node) });
    if (resolved === null || resolved.external) continue;
    const path = slashed(resolved.id);
    if (RUNTIME.test(ownPathOf(path) ?? '')) runtimes.add(source);
    else if (isShaderModulePath(path)) shaders.set(path, [...(shaders.get(path) ?? []), node]);
  }
  if (shaders.size === 0) return NONE;
  const { direct, wholeSources } = onlyLoaded(program, runtimes);
  const whole = new Set<string>();
  for (const source of wholeSources)
    whole.add(slashed((await context.resolve(source, id))?.id ?? ''));
  const loaded = new Map<string, string>();
  for (const [path, nodes] of shaders) {
    const names = nodes.flatMap(specifiersOf);
    const programs = names.filter((s) => importedName(s) === 'default');
    const plain = nodes.every((n) => Object.keys(attributesOf(n)).length === 0);
    if (programs.length === 0 || !plain || whole.has(path)) continue;
    if (!programs.every((s) => direct(localName(s))) || !(await takesLoadForm(context, path)))
      continue;
    const form = names.length === programs.length ? LOAD_FORM : LOAD_FORM_WITH_NAMES;
    loaded.set(path, `${path}?${form}`);
  }
  return loaded;
}

export async function resolveLoaded(
  context: LoadFormContext,
  loaded: LoadedShaders,
  source: string,
  importer: string,
  options: ResolveOptions = {},
): Promise<Resolved | null> {
  const resolved = await context.resolve(source, importer, { ...options, skipSelf: true });
  const form = resolved?.external ? undefined : loaded.get(slashed(resolved?.id ?? ''));
  return form === undefined ? resolved : { ...resolved, id: form };
}
