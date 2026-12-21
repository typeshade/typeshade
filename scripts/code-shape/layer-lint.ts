import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORDER_URL = new URL('./layer-order.json', import.meta.url);
const SRC_URL = new URL('../../src/', import.meta.url);
const EXTRA_DEPTH = 2;

export const BEGIN_MARKER = '# BEGIN layer-order overrides (bun run bake:lint-layers)';
export const END_MARKER = '# END layer-order overrides';

export interface LayerOverride {
  readonly files: string;
  readonly regex: string;
  readonly message: string;
}

const deepest = (dir: string): number =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .reduce((depth, entry) => Math.max(depth, 1 + deepest(`${dir}/${entry.name}`)), 0);

export function layerLintOverrides(): LayerOverride[] {
  const order: Record<string, string[]> = JSON.parse(readFileSync(ORDER_URL, 'utf8'));
  const src = fileURLToPath(SRC_URL).replace(/[\\/]$/, '');
  const layers = Object.keys(order);
  const maxDepth = Math.max(0, ...layers.map((layer) => deepest(`${src}/${layer}`))) + EXTRA_DEPTH;
  const overrides: LayerOverride[] = [];
  for (const layer of layers) {
    const allowed = order[layer]!;
    const stay = [layer, ...allowed].map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const message =
      `This import goes against the layer order of scripts/code-shape/layer-order.json: ` +
      `\`${layer}\` may import ${allowed.length === 0 ? 'no other directory' : allowed.map((name) => `\`${name}\``).join(', ')}. ` +
      `Move the code that both sides need into the lower layer, or move this file into the layer its imports belong to.`;
    for (let depth = 0; depth <= maxDepth; depth += 1) {
      const files = `src/${layer}/${'*/'.repeat(depth)}*.ts`;
      const climb = `(\\.\\./){${depth + 1}}`;
      const regex = `^${climb}(?!(${stay.join('|')})/)[^./][^/]*/`;
      overrides.push({ files, regex, message });
    }
  }
  return overrides;
}

export function layerLintToml(): string {
  const blocks = layerLintOverrides().map(
    ({ files, regex, message }) =>
      `[[lint.overrides]]\nfiles = ['${files}']\nexcludeFiles = ['**/*.test.ts']\n` +
      `rules = { "no-restricted-imports" = ["error", { patterns = [{ regex = '${regex}', message = '${message}' }] }] }\n`,
  );
  return `${BEGIN_MARKER}\n${blocks.join('\n')}${END_MARKER}\n`;
}
