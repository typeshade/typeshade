export interface GlVertexFormat {
  readonly type:
    | 'FLOAT'
    | 'HALF_FLOAT'
    | 'BYTE'
    | 'UNSIGNED_BYTE'
    | 'SHORT'
    | 'UNSIGNED_SHORT'
    | 'INT'
    | 'UNSIGNED_INT';
  readonly integer: boolean;
  readonly normalized: boolean;
  readonly size: number;
}

const TYPES: Readonly<Record<string, GlVertexFormat['type']>> = {
  float32: 'FLOAT',
  float16: 'HALF_FLOAT',
  unorm8: 'UNSIGNED_BYTE',
  snorm8: 'BYTE',
  unorm16: 'UNSIGNED_SHORT',
  snorm16: 'SHORT',
  uint8: 'UNSIGNED_BYTE',
  sint8: 'BYTE',
  uint16: 'UNSIGNED_SHORT',
  sint16: 'SHORT',
  uint32: 'UNSIGNED_INT',
  sint32: 'INT',
};

export function glVertexFormat(format: string): GlVertexFormat {
  const m = /^([a-z]+\d+)(?:x([234]))?$/.exec(format);
  const type = m === null ? undefined : TYPES[m[1]!];
  if (m === null || type === undefined)
    throw new TypeError(`Vertex format "${format}" is not supported yet on the WebGL2 tier.`);
  const kind = m[1]!.replace(/\d+$/, '');
  return {
    type,
    integer: kind === 'uint' || kind === 'sint',
    normalized: kind === 'unorm' || kind === 'snorm',
    size: m[2] === undefined ? 1 : Number(m[2]),
  };
}
