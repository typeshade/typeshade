import type { BindingDecl, StructDecl } from '../../ir/index.js';
import { reachedStructs } from '../../ir/reached-structs.js';
import { UnsupportedFeatureError } from '../../backend.js';

export function assertHostBlockStructsAreNotShared(
  structs: ReadonlyMap<string, StructDecl>,
  inScope: readonly BindingDecl[],
  moduleBlockOf: (b: BindingDecl) => string | undefined,
): void {
  const hostBlocks = inScope.filter(
    (b) => b.space === 'uniform' && b.owner === 'host' && b.type.kind === 'struct',
  );
  if (hostBlocks.length === 0) return;
  for (const owned of inScope) {
    if (owned.type.kind !== 'struct' || moduleBlockOf(owned) === undefined) continue;
    const reached = reachedStructs([owned.type.name], structs);
    for (const host of hostBlocks) {
      if (host.type.kind !== 'struct' || !reached.has(host.type.name)) continue;
      throw new UnsupportedFeatureError(
        `glsl-es300: struct '${host.type.name}' is the std140 block of the host-owned binding '${host.name}', so it cannot also be declared as a struct for the binding '${owned.name}'; a block name and a struct name cannot be one name in GLSL ES 3.00`,
      );
    }
  }
}
