import { describe } from '../../core/host-entry.js';

export const shown = (v: unknown): string => (typeof v === 'number' ? String(v) : describe(v));

/** The viewport of `setViewport`, checked against the tier's viewport limit `limit` (L). A `TypeError`
 *  names the first argument out of its range. Depths default to 0 and 1. */
export function viewportOf(
  x: unknown,
  y: unknown,
  width: unknown,
  height: unknown,
  minDepth: unknown,
  maxDepth: unknown,
  limit: number,
): {
  readonly rect: readonly [number, number, number, number];
  readonly minDepth: number;
  readonly maxDepth: number;
} {
  const whole: [string, unknown][] = [
    ['x', x],
    ['y', y],
    ['width', width],
    ['height', height],
  ];
  for (const [name, v] of whole)
    if (!Number.isInteger(v))
      throw new TypeError(`pass.setViewport takes whole numbers; ${name} is ${shown(v)}.`);
  const [xn, yn, wn, hn] = [x, y, width, height] as number[];
  for (const [name, v] of [
    ['width', wn],
    ['height', hn],
  ] as const)
    if (v! < 0 || v! > limit)
      throw new TypeError(
        `pass.setViewport takes a width and a height from 0 to ${limit}, the viewport limit here; got ${name} ${v}.`,
      );
  const edges: [string, number][] = [
    ['x', xn!],
    ['y', yn!],
    ['x + width', xn! + wn!],
    ['y + height', yn! + hn!],
  ];
  for (const [name, v] of edges) {
    const out = name === 'x' || name === 'y' ? v < -2 * limit : v > 2 * limit - 1;
    if (out)
      throw new TypeError(
        `pass.setViewport takes x and y from ${-2 * limit}, and x + width and y + height up to ${2 * limit - 1}, the viewport bounds here; got ${name} ${v}.`,
      );
  }
  const near = minDepth === undefined ? 0 : minDepth;
  const far = maxDepth === undefined ? 1 : maxDepth;
  if (!(
    typeof near === 'number' &&
    typeof far === 'number' &&
    near >= 0 &&
    near <= far &&
    far <= 1
  ))
    throw new TypeError(
      `pass.setViewport takes depths with 0 <= minDepth <= maxDepth <= 1; got minDepth ${shown(near)} and maxDepth ${shown(far)}.`,
    );
  return { rect: [xn!, yn!, wn!, hn!], minDepth: near, maxDepth: far };
}

/** The scissor rectangle of `setScissorRect`: whole numbers from 0 up, clipped to the attachment
 *  `size` when the runtime knows it (R19). A rectangle wholly outside keeps a zero size. */
export function scissorOf(
  x: unknown,
  y: unknown,
  width: unknown,
  height: unknown,
  size: { readonly width: number; readonly height: number } | undefined,
): readonly [number, number, number, number] {
  const whole: [string, unknown][] = [
    ['x', x],
    ['y', y],
    ['width', width],
    ['height', height],
  ];
  for (const [name, v] of whole)
    if (!Number.isInteger(v))
      throw new TypeError(`pass.setScissorRect takes whole numbers; ${name} is ${shown(v)}.`);
  for (const [name, v] of whole)
    if ((v as number) < 0)
      throw new TypeError(`pass.setScissorRect takes whole numbers from 0 up; got ${name} ${v}.`);
  const [x0, y0, w0, h0] = [x, y, width, height] as number[] as [number, number, number, number];
  if (size === undefined) return [x0, y0, w0, h0];
  const x1 = Math.min(x0, size.width);
  const y1 = Math.min(y0, size.height);
  return [
    x1,
    y1,
    Math.max(0, Math.min(x0 + w0, size.width) - x1),
    Math.max(0, Math.min(y0 + h0, size.height) - y1),
  ];
}

/** The blend constant of `setBlendConstant`: four numbers, each from 0 to 1. */
export function blendConstantOf(color: unknown): readonly [number, number, number, number] {
  if (typeof color !== 'object' || color === null || !('length' in color))
    throw new TypeError(`pass.setBlendConstant takes four numbers; color is ${describe(color)}.`);
  const xs = Array.from(color as ArrayLike<unknown>);
  if (xs.length !== 4)
    throw new TypeError(
      `pass.setBlendConstant takes four numbers; color has ${xs.length} numbers.`,
    );
  const i = xs.findIndex((x) => !(typeof x === 'number' && x >= 0 && x <= 1));
  if (i >= 0)
    throw new TypeError(
      `pass.setBlendConstant takes components from 0 to 1; got ${shown(xs[i])} in component ${i}.`,
    );
  return xs as unknown as [number, number, number, number];
}
