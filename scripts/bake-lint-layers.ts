// Rewrites the generated block of bunfig.toml: the layer-order `no-restricted-imports` overrides
// of `bun lint`, from scripts/code-shape/layer-order.json. `--check` fails when the block is stale.
import { readFileSync, writeFileSync } from 'node:fs';
import { BEGIN_MARKER, END_MARKER, layerLintToml } from './code-shape/layer-lint.js';

const BUNFIG = new URL('../bunfig.toml', import.meta.url);

export function bakedBunfig(current: string): string {
  const begin = current.indexOf(BEGIN_MARKER);
  const end = current.indexOf(END_MARKER);
  if (begin < 0 || end < begin)
    throw new Error(`bunfig.toml lacks ${BEGIN_MARKER} … ${END_MARKER}`);
  return current.slice(0, begin) + layerLintToml() + current.slice(end + END_MARKER.length + 1);
}

if (import.meta.main) {
  const current = readFileSync(BUNFIG, 'utf8');
  const next = bakedBunfig(current);
  if (process.argv.includes('--check')) {
    if (next !== current) {
      console.error('bunfig.toml layer-order block is stale: run `bun run bake:lint-layers`.');
      process.exit(1);
    }
  } else writeFileSync(BUNFIG, next);
}
