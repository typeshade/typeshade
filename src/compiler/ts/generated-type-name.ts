import type { ShaderType } from '../../core/ir/types.js';
import { typeKey } from '../../core/ir/types.js';
import { logicalTypeKey } from './optional/logical-type.js';

const codePoint = (character: string): string => `u${character.codePointAt(0)!.toString(16)}_`;

export function structNameText(name: string): string {
  if (/^[A-Z][A-Za-z0-9]*$/.test(name)) return name;
  if (/^[A-Za-z0-9_]+$/.test(name)) return `n${name.length}_${name}`;
  const text = name.replace(/[^A-Za-tv-z0-9]/gu, codePoint);
  return `x${text.length}_${text}`;
}

export const typeKeyText = (key: string): string =>
  key.replace(/struct:([^<>,:]+)/g, (_, name: string) => `struct_${structNameText(name)}`);

export const typeNameText = (type: ShaderType): string =>
  type.kind === 'struct' ? structNameText(type.name) : typeKeyText(typeKey(type));

export const logicalTypeNameText = (type: ShaderType): string =>
  logicalTypeKey(type) === typeKey(type) ? typeNameText(type) : typeKeyText(logicalTypeKey(type));

export const generatedTypeName = (prefix: string, parts: readonly string[]): string =>
  `${prefix}${parts
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+$/, '')}`;
