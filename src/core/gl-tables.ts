import type { Pack } from './manifest-types.js';

export type GlTables = Pack['gl'];

export const LOAD_GL: unique symbol = Symbol.for('typeshade.loadGl') as never;

export function glTablesOf(manifest: Pack): GlTables | Promise<GlTables> {
  try {
    return manifest.gl;
  } catch (error) {
    const load = (error as { readonly [LOAD_GL]?: () => Promise<GlTables> } | undefined)?.[LOAD_GL];
    if (load === undefined) throw error;
    return load();
  }
}
