import type { FaceExport } from '../host-face-contracts.js';
import { viewName } from './library-names.js';

export function structNames(exports: readonly FaceExport[], results: boolean): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of exports)
    if (e.kind === 'struct' || (e.kind === 'class' && !(results && e.abstract)))
      out.set(e.type.s, viewName(e.name));
  return out;
}
