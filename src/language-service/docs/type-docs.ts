import { nameTable } from '../../core/name-table.js';
import { ENGLISH } from './text/en/index.js';

/** One Markdown sentence per GPU type name in `SUPPORTED_TYPE_NAMES`. */
export const TYPE_DOCS: Readonly<Record<string, string>> = nameTable(ENGLISH.types);
