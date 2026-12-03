import type { CheckTable } from '../../core/check-sites.js';
import { WORDS } from '../../core/host-pack-binding.js';
import type { PackBinding } from '../../core/manifest-types.js';

import { ERROR_SLOT } from '../../core/host-entry/recorded-batch.js';

export { ERROR_SLOT };

export const errorSlot = (t: CheckTable, stage: 'compute' | 'fragment'): PackBinding => ({
  name: ERROR_SLOT,
  emitted: ERROR_SLOT,
  emittedGlsl: ERROR_SLOT,
  group: t.group,
  binding: t.binding,
  type: 'array<u32>',
  stages: [stage],
  space: 'storage',
  access: 'read_write',
  resource: { resourceKind: 'storage-buffer' },
  layout: WORDS,
});
