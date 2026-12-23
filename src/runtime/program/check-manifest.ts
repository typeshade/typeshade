import { hostTextRefusal } from '../../core/host-refusal.js';
import { PACK_SCHEMA, type Pack } from '../../core/manifest-types.js';
import { VERSION } from '../../core/version.js';

export function checkManifest(program: unknown): asserts program is Pack {
  if (typeof program !== 'object' || program === null || !('wgsl' in program))
    throw new TypeError(
      'load() takes a manifest: packModule()’s result, or a module’s default export.',
    );
  const m = program as Pack;
  if (m.schema !== PACK_SCHEMA)
    throw new TypeError(
      `This manifest is schema ${String(m.schema)} (written by typeshade ${m.compiler ?? 'unknown'}); this runtime (typeshade ${VERSION}) reads schema ${PACK_SCHEMA}.`,
    );
  if (m.requires !== undefined && m.requires.length > 0)
    throw hostTextRefusal(
      m.entries.find((e) => e.line !== undefined)?.line?.file,
      m.requires.map((r) => r.name),
    );
}
