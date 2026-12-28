// Implements: Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { isShaderModulePath } from './compiler/ts/host-face.js';
import { onlyLoaded, type Node } from './vite-load-form/uses.js';

export const LOADS = '\0typeshade-load:';
export const TAKES_LOAD_FORM = '\0typeshade-takes-load-form';

const RUNTIME = /^runtime\.[cm]?[jt]s$/;
const KEEPS_EVERY_FIELD = /\bmanifest\b/;

interface Resolved {
  readonly id: string;
  readonly external?: unknown;
}

export interface LoadFormContext {
  parse(code: string): unknown;
  resolve(
    source: string,
    importer: string,
    options?: { readonly skipSelf: boolean },
  ): Promise<Resolved | null>;
}

export async function takesLoadForm(context: unknown, id: string): Promise<boolean> {
  const { resolve } = (context ?? {}) as Partial<LoadFormContext>;
  const taken = await resolve?.call(context, TAKES_LOAD_FORM, id, { skipSelf: false });
  return taken != null && !taken.external;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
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

function namedImport(specifier: Node): string {
  const imported = importedName(specifier) as string;
  const local = localName(specifier);
  if (imported === local) return local;
  const isString = (specifier['imported'] as Node).type === 'Literal';
  return `${isString ? JSON.stringify(imported) : imported} as ${local}`;
}

function inPlaceOf(statement: string, text: string): string {
  const lines = statement.split('\n');
  return lines.length === 1
    ? text.padEnd(statement.length)
    : `${text}${'\n'.repeat(lines.length - 1)}${' '.repeat(lines.at(-1)!.length)}`;
}

function withoutDefault(code: string, node: Node, specifiers: readonly Node[]): Edit {
  const named = specifiers.filter((s) => importedName(s) !== 'default');
  const text =
    named.length === 0
      ? ''
      : `import{${named.map(namedImport).join()}}from${JSON.stringify(sourceOf(node))};`;
  return {
    start: node.start,
    end: node.end,
    text: inPlaceOf(code.slice(node.start, node.end), text),
  };
}

export async function withLoadForms(
  context: LoadFormContext,
  ownPathOf: (path: string) => string | undefined,
  code: string,
  id: string,
): Promise<string | undefined> {
  if (!/\.shade\b/.test(code) || KEEPS_EVERY_FIELD.test(code)) return undefined;
  let program: Node;
  try {
    program = context.parse(code) as Node;
  } catch {
    return undefined;
  }
  const imports = (program['body'] as readonly Node[]).filter(
    (n) => n.type === 'ImportDeclaration',
  );
  const runtimes = new Set<string>();
  const shaders = new Map<Node, string>();
  for (const node of imports) {
    const source = sourceOf(node)!;
    const resolved = await context.resolve(source, id);
    if (resolved === null || resolved.external) continue;
    const path = resolved.id.replace(/\\/g, '/');
    if (RUNTIME.test(ownPathOf(path) ?? '')) runtimes.add(source);
    else if (isShaderModulePath(path) && (await takesLoadForm(context, path)))
      shaders.set(node, path);
  }
  if (shaders.size === 0) return undefined;
  const { direct, wholeSources } = onlyLoaded(program, runtimes);
  const whole = new Set<string | undefined>();
  for (const source of wholeSources)
    whole.add((await context.resolve(source, id))?.id.replace(/\\/g, '/'));
  const edits: Edit[] = [];
  const added: string[] = [];
  for (const [node, path] of shaders) {
    const specifiers = node['specifiers'] as readonly Node[];
    const programs = specifiers.filter((s) => importedName(s) === 'default').map(localName);
    const attributes = (node['attributes'] as readonly Node[] | undefined) ?? [];
    if (programs.length === 0 || attributes.length > 0 || whole.has(path)) continue;
    if (!programs.every(direct)) continue;
    edits.push(withoutDefault(code, node, specifiers));
    for (const name of programs) added.push(`import ${name} from ${JSON.stringify(LOADS + path)};`);
  }
  if (edits.length === 0) return undefined;
  let out = '';
  let at = 0;
  for (const { start, end, text } of edits) {
    out += code.slice(at, start) + text;
    at = end;
  }
  return `${out}${code.slice(at)}\n${added.join('')}\n`;
}
