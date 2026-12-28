import { STORAGE_TEXTURE_DIM } from './handle-names.js';
import { formatNeededSentence } from './storage-texture.js';

export const UNSPELLED_STORAGE_1D = 'texture_storage_1d';

const UNSPELLED_1D_REMEDY = 'Use a texture_storage_2d of height 1, or a storage array.';

export const unspelledTypeSentence = (name: string): string | undefined => {
  if (name === UNSPELLED_STORAGE_1D)
    return `"${name}" is not supported yet. ${UNSPELLED_1D_REMEDY}`;
  return Object.hasOwn(STORAGE_TEXTURE_DIM, name) ? formatNeededSentence(name) : undefined;
};

export const unspelledDeclareSentence = (declared: string, type: string): string | undefined =>
  type === UNSPELLED_STORAGE_1D
    ? `declare "${declared}" is a ${type}, which is not supported yet. ${UNSPELLED_1D_REMEDY}`
    : undefined;
