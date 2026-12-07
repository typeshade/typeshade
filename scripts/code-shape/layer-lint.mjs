import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORDER_URL = new URL('./layer-order.json', import.meta.url);
const SRC_URL = new URL('../../src/', import.meta.url);
const EXTRA_DEPTH = 2;

const deepest = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .reduce((depth, entry) => Math.max(depth, 1 + deepest(`${dir}/${entry.name}`)), 0);

export function layerLintConfigs() {
  const order = JSON.parse(readFileSync(ORDER_URL, 'utf8'));
  const src = fileURLToPath(SRC_URL).replace(/[\\/]$/, '');
  const layers = Object.keys(order);
  const maxDepth = Math.max(0, ...layers.map((layer) => deepest(`${src}/${layer}`))) + EXTRA_DEPTH;
  const configs = [];
  for (const layer of layers) {
    const stay = [layer, ...order[layer]].map((name) =>
      name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    );
    const message =
      `This import goes against the layer order of scripts/code-shape/layer-order.json: ` +
      `\`${layer}\` may import ${order[layer].length === 0 ? 'no other directory' : order[layer].map((name) => `\`${name}\``).join(', ')}. ` +
      `Move the code that both sides need into the lower layer, or move this file into the layer its imports belong to.`;
    for (let depth = 0; depth <= maxDepth; depth += 1) {
      const files = `src/${layer}/${'*/'.repeat(depth)}*.ts`;
      const climb = `(\\.\\./){${depth + 1}}`;
      const regex = `^${climb}(?!(${stay.join('|')})/)[^./][^/]*/`;
      configs.push({
        files: [files],
        ignores: ['**/*.test.ts'],
        rules: { 'no-restricted-imports': ['error', { patterns: [{ regex, message }] }] },
      });
    }
  }
  return configs;
}
