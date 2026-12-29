import type { ShaderType } from '../../../../core/ir/types.js';
import { logicalTypeKey } from '../../optional.js';

type Part = string | undefined | readonly (string | number)[];

export const copyKey = (...parts: readonly Part[]): string => JSON.stringify(parts);

export const typesKey = (types: readonly ShaderType[]): string =>
  JSON.stringify(types.map(logicalTypeKey));
