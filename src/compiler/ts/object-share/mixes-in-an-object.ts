import type { Expression } from 'typescript/ast';
import type { Reader } from '../source-types.js';
import { typeMayMixInAnObject } from './declared-types.js';
import { typeSources } from './type-sources.js';

export const mayMixInAnObject = (place: Expression, reader: Reader): boolean =>
  typeSources(place, reader).some(
    (source) =>
      source === 'unknown' ||
      (typeof source === 'object' && 'type' in source && typeMayMixInAnObject(source.type)),
  );
