import type { DeclaredSymbol } from '../../compiler/ts/symbols.js';
import type { ShaderType } from '../../core/ir/types.js';
import { wgslType } from '../../core/backends/wgsl.js';
import { spellVectorOrMatrix } from './vector-spelling.js';
import { optionalInner, optionalAbsence } from '../../compiler/ts/optional.js';
import {
  collectionKeyOf,
  keysOf,
  keyTypeText,
  recordOf,
  recordKeyText,
} from '../../compiler/ts/key-types.js';
import type { StructNames } from './types.js';

// Why: `wgslType` throws SD0040 on `f64`, `vecN<f64>` and `matNxN<f64>`, which are pre-lowering types.

export function spellShaderType(t: ShaderType, struct: StructNames = (name) => name): string {
  const spell = (inner: ShaderType): string => spellShaderType(inner, struct);
  const optional = optionalInner(t);
  if (optional !== undefined)
    return `${spell(optional)}${optionalAbsence(t)! & 2 ? ' | null' : ''}${optionalAbsence(t)! & 1 ? ' | undefined' : ''}`;
  const keys = keysOf(t);
  if (keys !== undefined) return keyTypeText(keys);
  const rec = recordOf(t);
  if (rec !== undefined && t.kind === 'array')
    return `Record<${recordKeyText(rec)}, ${spell(t.elem)}>`;
  if (t.kind === 'collection') {
    const members = keysOf(collectionKeyOf(t));
    const key = members === undefined ? t.key : keyTypeText(members);
    return t.value === undefined ? `Set<${key}>` : `Map<${key}, ${spell(t.value)}>`;
  }
  const library = (written: string): string =>
    written.replace(/^\w+/, (name) => struct.library?.(name) ?? name);
  const vectorOrMatrix = spellVectorOrMatrix(t);
  if (vectorOrMatrix !== undefined) return library(vectorOrMatrix);
  switch (t.kind) {
    case 'struct':
      return struct(t.name);
    case 'f64':
      return library('f64');
    case 'array':
      return t.size !== undefined
        ? library(`array<${spell(t.elem)}, ${t.size}>`)
        : library(`array<${spell(t.elem)}>`);
    default:
      return library(wgslType(t));
  }
}

export const typesOf = (symbol: DeclaredSymbol): string =>
  [spellShaderType(symbol.type), ...(symbol.params ?? []).map((p) => spellShaderType(p.type))].join(
    '|',
  );

export function withDeclaredName(name: string, emitted: string, to: string): string {
  if (name === emitted) return to;
  return name.startsWith(`${emitted}_`) ? `${to}${name.slice(emitted.length)}` : name;
}
