import { readFileSync } from 'node:fs';

const ORDER_URL = new URL('./layer-order.json', import.meta.url);

export interface LayerZone {
  readonly target: string;
  readonly from: readonly string[];
  readonly except: readonly string[];
  readonly message: string;
}

export function layerLintZones(): LayerZone[] {
  const order: Record<string, string[]> = JSON.parse(readFileSync(ORDER_URL, 'utf8'));
  return Object.entries(order).map(([layer, allowed]) => ({
    target: `./src/${layer}`,
    from: ['./src/*/**'],
    except: [layer, ...allowed].map((name) => `**/src/${name}/**`),
    message:
      `This import goes against the layer order of scripts/code-shape/layer-order.json: ` +
      `\`${layer}\` may import ${allowed.length === 0 ? 'no other directory' : allowed.map((name) => `\`${name}\``).join(', ')}. ` +
      `Move the code that both sides need into the lower layer, or move this file into the layer its imports belong to.`,
  }));
}
