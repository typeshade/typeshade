import type { ShaderType } from '../../core/ir/types.js';
import { typeKey } from '../../core/ir/types.js';
import { typeKeyText, typeNameText } from '../../core/ir/type-name-text.js';
import { logicalTypeKey } from './optional/logical-type.js';

export { typeKeyText, typeNameText };

export const logicalTypeNameText = (type: ShaderType): string =>
  logicalTypeKey(type) === typeKey(type) ? typeNameText(type) : typeKeyText(logicalTypeKey(type));

export const generatedTypeName = (prefix: string, parts: readonly string[]): string =>
  `${prefix}${parts
    .join('_')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_+$/, '')}`;
