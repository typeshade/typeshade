import type { FuncDecl } from './nodes.js';

export type MadeFunc = FuncDecl & { readonly made: true };

export const markMade = (f: FuncDecl): MadeFunc => ({ ...f, made: true });

export const isMade = (f: FuncDecl): boolean => 'made' in f;
