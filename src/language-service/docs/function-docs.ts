import { ENGLISH } from './text/en/index.js';

/** One Markdown sentence per builtin function: free math functions, expansions, casts, vector
 * constructors, array, fill, uniform, storage, and random. Shared by `hover.ts` and `completions.ts`. */
export const FUNCTION_DOCS: Readonly<Record<string, string>> = ENGLISH.functions;
