import { createDevice } from '../src/runtime/device.js';
import { array } from '../src/runtime.js';
import type { Pack } from '../src/core/manifest-types.js';

export interface WebGl2Run {
  readonly tier: string;
  readonly words: number[];
  readonly passes: number;
}

export async function runWebGl2(
  pack: Pack,
  invocations: number,
  elements: number,
  most: number[],
  least: number[],
): Promise<WebGl2Run> {
  const device = await createDevice({ prefer: ['webgl2'], programs: [pack] });
  const mostWords = array(Uint32Array.from(most));
  const leastWords = array(Uint32Array.from(least));
  const pipeline = await device.load(pack).compute('main');
  const frame = device.frame();
  frame.dispatch(pipeline, { most: mostWords, least: leastWords }, invocations / 64);
  await frame.submit();
  const words = [
    ...(await mostWords.read()).subarray(0, elements * 2),
    ...(await leastWords.read()).subarray(0, elements * 2),
  ];
  const tier = device.tier;
  await device.dispose();
  return { tier, words, passes: 0 };
}

(globalThis as { runWebGl2?: typeof runWebGl2 }).runWebGl2 = runWebGl2;
