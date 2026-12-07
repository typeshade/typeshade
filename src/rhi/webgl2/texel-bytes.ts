import type { GlFormat } from './format.js';

const SIZED = /^(?:r|rg|rgba|bgra)(8|16|32)/;

export function texelBytes(format: string, fmt: GlFormat): number {
  const m = SIZED.exec(format);
  return m === null ? 4 : (fmt.channels * Number(m[1])) / 8;
}
