import type { FaceExport, StructAlias } from '../host-face-contracts.js';
import { viewName } from './library-names.js';

export function structNames(exports: readonly FaceExport[], results: boolean): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of exports)
    if (e.kind === 'struct' || (e.kind === 'class' && !(results && e.abstract)))
      out.set(e.type.s, viewName(e.name));
  const owned = new Set(exports.flatMap((e) => (e.kind === 'class' ? [e.type.s] : [])));
  for (const e of exports)
    if (e.kind === 'alias' && !out.has(e.type.s) && !owned.has(e.type.s))
      out.set(e.type.s, viewName(e.name));
  return out;
}

export function aliasView(
  e: StructAlias,
  named: ReadonlyMap<string, string>,
  body: () => string,
): string {
  const name = viewName(e.name);
  const owner = named.get(e.type.s);
  return owner === undefined || owner === name
    ? `export type ${name} = ${body()};`
    : `export type ${name} = ${owner};`;
}
