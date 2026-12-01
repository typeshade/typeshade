import type { ShaderType, StructDecl } from '../../../core/ir/index.js';
import { typeLayout } from '../../../core/reflect/layout.js';
import { authorTypeText } from '../written-context.js';

export const MAX_BYTES = 4294967295;
export const MAX_ELEMENTS_OUTSIDE_STORAGE = 65535;

export type ArrayShape = Extract<ShaderType, { kind: 'array' }>;
export type Structs = ReadonlyMap<string, StructDecl>;

const NO_STRUCTS: Structs = new Map();

function layoutOf(t: ShaderType, structs: Structs): { size: number; align: number } | undefined {
  try {
    return typeLayout(t, 'std430', structs);
  } catch {
    return undefined;
  }
}

const hasFixedLength = (t: ArrayShape): t is ArrayShape & { size: number } =>
  t.size !== undefined && t.sizeOverride === undefined;

export function arrayBytes(t: ArrayShape, structs: Structs = NO_STRUCTS): bigint | undefined {
  if (!hasFixedLength(t)) return undefined;
  const one = layoutOf({ kind: 'array', elem: t.elem, size: 1 }, structs);
  return one === undefined ? undefined : BigInt(t.size) * BigInt(one.size);
}

export function bytesSentence(t: ArrayShape, structs: Structs = NO_STRUCTS): string | undefined {
  const bytes = arrayBytes(t, structs);
  if (bytes === undefined || bytes <= BigInt(MAX_BYTES)) return undefined;
  return `${authorTypeText(t)} takes ${bytes} bytes, and a list takes at most ${MAX_BYTES}.`;
}

export function firstOverBytes(
  t: ShaderType,
  structs: Structs = NO_STRUCTS,
): { readonly array: ArrayShape; readonly sentence: string } | undefined {
  if (t.kind !== 'array') return undefined;
  const inner = firstOverBytes(t.elem, structs);
  if (inner !== undefined) return inner;
  const sentence = bytesSentence(t, structs);
  return sentence === undefined ? undefined : { array: t, sentence };
}

export function structBytesSentence(name: string, structs: Structs): string | undefined {
  const layout = layoutOf({ kind: 'struct', name }, structs);
  if (layout === undefined || layout.size <= MAX_BYTES) return undefined;
  return `${authorTypeText({ kind: 'struct', name })} takes ${BigInt(layout.size)} bytes, and a struct takes at most ${MAX_BYTES}.`;
}

export function firstOverCount(
  t: ShaderType,
  structs: Structs,
  seen: Set<string> = new Set(),
): { readonly array: ArrayShape; readonly holder?: string } | undefined {
  if (t.kind === 'array') {
    if (hasFixedLength(t) && t.size > MAX_ELEMENTS_OUTSIDE_STORAGE) return { array: t };
    return firstOverCount(t.elem, structs, seen);
  }
  if (t.kind !== 'struct' || seen.has(t.name)) return undefined;
  seen.add(t.name);
  for (const field of structs.get(t.name)?.fields ?? []) {
    const found = firstOverCount(field.type, structs, seen);
    if (found !== undefined) return { array: found.array, holder: found.holder ?? t.name };
  }
  return undefined;
}

export function countSentence(found: {
  readonly array: ArrayShape;
  readonly holder?: string;
}): string {
  const subject =
    found.holder === undefined
      ? `${authorTypeText(found.array)} has`
      : `${authorTypeText({ kind: 'struct', name: found.holder })} holds ${authorTypeText(found.array)}, which has`;
  return (
    `${subject} ${found.array.size} elements, and a list outside storage holds at most ` +
    `${MAX_ELEMENTS_OUTSIDE_STORAGE}: larger lists are not supported yet outside storage<…>.`
  );
}
