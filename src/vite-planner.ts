export interface BundleEntry {
  readonly type: string;
  readonly fileName: string;
}

interface BundleChunk extends BundleEntry {
  code: string;
  readonly facadeModuleId: string | null;
  readonly moduleIds?: readonly string[];
  readonly isEntry: boolean;
  readonly isImplicitEntry?: boolean;
  imports: string[];
  dynamicImports: string[];
}

export type Parse = (code: string) => unknown;

interface SyntaxNode {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly callee?: SyntaxNode;
  readonly object?: SyntaxNode;
  readonly property?: { readonly name?: string };
  readonly source?: { readonly value?: unknown };
}

const normalized = (path: string): string => path.replace(/\\/g, '/');

const MENTIONS_FUSE = /\bfuse\b/;

const PLANNER = /\/core\/fuse-plan\.[cm]?[jt]s$/;

const IN_ORDER = /\/core\/fuse-inorder\.[cm]?[jt]s$/;

export function packageDirectory(url: string): string {
  const path = decodeURIComponent(url.replace(/^file:\/\//, ''));
  const directory = path.slice(0, path.lastIndexOf('/') + 1);
  return normalized(/^\/[A-Za-z]:/.test(directory) ? directory.slice(1) : directory);
}

export const isOwnModule = (directory: string, path: string): boolean =>
  normalized(path).startsWith(directory);

export const mentionsFuse = (code: string): boolean => MENTIONS_FUSE.test(code);

const EXECUTOR_MODULE = /\/core\/fuse-executors\.[cm]?[jt]s$/;

const IN_ORDER_IMPORT = /=> import\('\.\/fuse-inorder\.js'\)/;

export function withPlannerExecutor(path: string, code: string): string | undefined {
  if (!EXECUTOR_MODULE.test(normalized(path)) || !IN_ORDER_IMPORT.test(code)) return undefined;
  return code.replace(
    IN_ORDER_IMPORT,
    "=> Date.now() < 0 ? import('./fuse-inorder.js') : import('./fuse-plan.js')",
  );
}

const basename = (file: string): string => file.slice(file.lastIndexOf('/') + 1);

const isChunk = (entry: BundleEntry): entry is BundleChunk => entry.type === 'chunk';

const facadeOf = (chunk: BundleChunk, pattern: RegExp): boolean =>
  chunk.facadeModuleId !== null && pattern.test(normalized(chunk.facadeModuleId));

const holds = (chunk: BundleChunk, pattern: RegExp): boolean =>
  facadeOf(chunk, pattern) || (chunk.moduleIds ?? []).some((id) => pattern.test(normalized(id)));

function reachable(chunks: readonly BundleChunk[]): Set<string> {
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const seen = new Set<string>();
  const stack = chunks.filter((c) => c.isEntry || c.isImplicitEntry === true);
  while (stack.length > 0) {
    const chunk = stack.pop()!;
    if (seen.has(chunk.fileName)) continue;
    seen.add(chunk.fileName);
    for (const next of [...chunk.imports, ...chunk.dynamicImports]) {
      const target = byName.get(next);
      if (target !== undefined) stack.push(target);
    }
  }
  return seen;
}

function eachNode(node: unknown, visit: (node: SyntaxNode) => void): void {
  if (Array.isArray(node)) {
    for (const child of node) eachNode(child, visit);
    return;
  }
  if (typeof node !== 'object' || node === null) return;
  if (typeof (node as SyntaxNode).type === 'string') visit(node as SyntaxNode);
  for (const child of Object.values(node)) eachNode(child, visit);
}

function withoutProjection(code: string, file: string, parse: Parse): string {
  const cuts: { from: number; to: number; keep: string }[] = [];
  eachNode(parse(code), (node) => {
    const callee = node.type === 'CallExpression' ? node.callee : undefined;
    const imported = callee?.type === 'MemberExpression' ? callee.object : undefined;
    if (callee?.property?.name !== 'then' || imported?.type !== 'ImportExpression') return;
    const source = imported.source?.value;
    if (typeof source !== 'string' || basename(source) !== file) return;
    cuts.push({ from: node.start, to: node.end, keep: code.slice(imported.start, imported.end) });
  });
  return cuts
    .sort((a, b) => b.from - a.from)
    .reduce((out, c) => out.slice(0, c.from) + c.keep + out.slice(c.to), code);
}

export function dropFusePlanner(bundle: Record<string, BundleEntry>, parse: Parse): boolean {
  const chunks = Object.values(bundle).filter(isChunk);
  const planner = chunks.find((c) => holds(c, PLANNER));
  const inOrder = chunks.find((c) => facadeOf(c, IN_ORDER));
  if (planner === undefined || inOrder === undefined) return false;
  const rest = chunks.map((c) => ({
    ...c,
    dynamicImports: c.dynamicImports.filter((f) => f !== planner.fileName),
  }));
  const stays = reachable(rest);
  if (chunks.some((c) => stays.has(c.fileName) && c.imports.includes(planner.fileName)))
    return false;
  const importers = chunks.filter((c) => c.dynamicImports.includes(planner.fileName));
  for (const chunk of importers) {
    chunk.code = withoutProjection(chunk.code, basename(planner.fileName), parse)
      .replaceAll(planner.fileName, inOrder.fileName)
      .replaceAll(basename(planner.fileName), basename(inOrder.fileName));
    chunk.dynamicImports = [
      ...new Set(chunk.dynamicImports.map((f) => (f === planner.fileName ? inOrder.fileName : f))),
    ];
  }
  const kept = reachable(chunks);
  for (const chunk of chunks)
    if (!kept.has(chunk.fileName)) {
      delete bundle[chunk.fileName];
      delete bundle[`${chunk.fileName}.map`];
    }
  return true;
}
