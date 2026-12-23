import { ENGLISH } from '../../text/en/index.js';
import type { FormText } from '../types.js';

const t = ENGLISH.forms.texture;

export const key = (name: string, ...types: string[]): string => `${name}(${types.join(', ')})`;

export const ELEMENT_TYPE_PARAMS: FormText['typeParams'] = { E: t.sampledElement };
export const STORAGE_TYPE_PARAMS: FormText['typeParams'] = { F: t.texelFormat, A: t.anyAccess };
export const LOAD_TYPE_PARAMS: FormText['typeParams'] = { F: t.texelFormat, A: t.loadAccess };
export const STORE_TYPE_PARAMS: FormText['typeParams'] = { F: t.texelFormat, A: t.storeAccess };
