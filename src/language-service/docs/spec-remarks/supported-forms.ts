import { COREDEF } from '../../../core/builtins/coredef.js';
import type { CoreDefRow } from '../../../core/builtins/coredef-types.js';
import { claimOf, OVERLAID_COREDEF } from '../../../core/builtins/overlay.js';
import { parameterName } from '../parameter-names/index.js';
import type { RemarksForm } from './remarks.js';

const PLACEHOLDER = /^p\d+$/;

export const declaredNames = (row: CoreDefRow): readonly string[] =>
  row.params.map((p, i) => (PLACEHOLDER.test(p.name) ? parameterName(row.signature, i) : p.name));

export function supportedRemarksForms(): readonly RemarksForm[] {
  return OVERLAID_COREDEF.rows
    .filter((row) => row.kind === 'fn' && claimOf(row, COREDEF.matchers)?.status === 'SUPPORTED')
    .map((row) => ({ row, names: declaredNames(row) }));
}
