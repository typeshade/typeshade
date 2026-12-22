import type { SourceFile } from 'typescript/ast';
import { hostExportsOf, type HostDeclared } from '../host-exports.js';
import { REASON } from '../host-face-shared.js';

export interface ExportRef {
  readonly name: string;
  readonly decl?: HostDeclared;
  readonly missing?: string;
}

export function exportsOf(sf: SourceFile): ExportRef[] {
  return hostExportsOf(sf).map((r) =>
    r.missing === undefined ? r : { name: r.name, missing: REASON[r.missing] },
  );
}
