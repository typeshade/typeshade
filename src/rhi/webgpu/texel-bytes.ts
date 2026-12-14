const NAMED = /^(?:r|rg|rgba|bgra)(8|16|32)/;

const FIXED: Readonly<Record<string, number>> = {
  depth16unorm: 2,
  depth24plus: 4,
  depth32float: 4,
  rgb10a2unorm: 4,
  rg11b10ufloat: 4,
};

export function texelBytesOf(format: string): number | undefined {
  const fixed = FIXED[format];
  if (fixed !== undefined) return fixed;
  const m = NAMED.exec(format);
  if (m === null) return undefined;
  const channels =
    format.startsWith('rgba') || format.startsWith('bgra') ? 4 : format.startsWith('rg') ? 2 : 1;
  return (channels * Number(m[1])) / 8;
}
