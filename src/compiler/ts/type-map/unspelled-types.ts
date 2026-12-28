export const UNSPELLED_STORAGE_1D = 'texture_storage_1d';

const UNSPELLED_1D_REMEDY = 'Use a texture_storage_2d of height 1, or a storage array.';

export const unspelledTypeSentence = (name: string): string | undefined =>
  name === UNSPELLED_STORAGE_1D
    ? `"${name}" is not supported yet. ${UNSPELLED_1D_REMEDY}`
    : undefined;

export const unspelledDeclareSentence = (declared: string, type: string): string | undefined =>
  type === UNSPELLED_STORAGE_1D
    ? `declare "${declared}" is a ${type}, which is not supported yet. ${UNSPELLED_1D_REMEDY}`
    : undefined;
