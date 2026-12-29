import { PART_IMPORT } from './vite-parts.js';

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
  path.startsWith(PART_IMPORT) || normalized(path).startsWith(directory);

export const mentionsFuse = (code: string): boolean => MENTIONS_FUSE.test(code);

const EXECUTOR_MODULE = /\/core\/fuse-executors\.[cm]?[jt]s$/;

const IN_ORDER_IMPORT = /=> import\('\.\/fuse-inorder\.js'\)/;

export function withPlannerExecutor(path: string, code: string): string | undefined {
  if (!EXECUTOR_MODULE.test(normalized(path)) || !IN_ORDER_IMPORT.test(code)) return undefined;
  return code.replace(
    IN_ORDER_IMPORT,
    "=> (Date.now() < 0 ? import('./fuse-inorder.js') : import('./fuse-plan.js')).then((m) => (m?.runPlan ? m : import('./fuse-inorder.js')))",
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

export function dropFusePlanner(bundle: Record<string, BundleEntry>): boolean {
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
    chunk.code = chunk.code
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
