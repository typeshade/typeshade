import type { HostFill } from '../host-face/param-fill.js';
import { GAP_SENTENCE } from '../host-face/param-fill.js';

export function mark(name: string, fill: HostFill | undefined): string {
  return fill?.optional.some((o) => o.name === name) === true ? `${name}?` : name;
}

export function paramText(
  p: { readonly name: string },
  type: string,
  fill: HostFill | undefined,
): string {
  return `${mark(p.name, fill)}: ${type}`;
}

export function gapSentence(fill: HostFill | undefined): string | undefined {
  return fill === undefined || fill.gaps.length === 0
    ? undefined
    : fill.gaps.map(GAP_SENTENCE).join(' ');
}
