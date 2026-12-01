// Implements: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).
import type { SameMistake } from './same-mistake-type.js';
import { NAME_MISTAKES } from './same-mistake-names.js';
import { CLASS_MISTAKES } from './same-mistake-classes.js';
import { STATEMENT_MISTAKES } from './same-mistake-statements.js';
import { CALL_MISTAKES } from './same-mistake-calls.js';
import { TYPE_MISTAKES } from './same-mistake-types.js';
import { IMPORT_MISTAKES } from './same-mistake-imports.js';

export const SAME_MISTAKE: readonly SameMistake[] = [
  ...NAME_MISTAKES,
  ...CLASS_MISTAKES,
  ...STATEMENT_MISTAKES,
  ...CALL_MISTAKES,
  ...TYPE_MISTAKES,
  ...IMPORT_MISTAKES,
];
