import type { Kind } from './kinds.js';
import { FUNCTION_PROGRAMS } from './programs-functions.js';
import { OBJECT_PROGRAMS } from './programs-objects.js';
import { VALUE_PROGRAMS } from './programs-values.js';

export interface Program {
  readonly name: string;
  readonly targets: readonly Kind[];
  readonly renames: readonly string[];
  readonly also?: readonly (readonly [string, Kind])[];
  readonly source: string;
}

export const PROGRAMS: readonly Program[] = [
  ...OBJECT_PROGRAMS,
  ...FUNCTION_PROGRAMS,
  ...VALUE_PROGRAMS,
];
