import type { CollectedStruct } from '../struct-model.js';
import { promoteClassValues } from './field-shapes.js';
import type { Candidate } from './candidate.js';
import { withUnimplementedAbstracts, checkOverrideKinds } from './abstract-checks.js';
import type { CollectionState } from './collection-state.js';
import { refuseStructCycles } from './cycles.js';
import { checkLocationSlots } from './entry-io.js';
import { applyInheritance } from './inheritance.js';
import { withContractSets } from './contracts.js';
import { withTaggedUnions } from '../tagged/union-fields.js';

export function finaliseStructs(
  state: CollectionState,
  candidates: ReadonlyMap<string, Candidate>,
  reachable: ReadonlySet<string>,
): CollectedStruct[] {
  const { sourceFile, diagnostics, out, nodeOf, refusedFunctions } = state;
  const inherited = applyInheritance(
    out.map((s): CollectedStruct => {
      const more = refusedFunctions.get(s.decl.name);
      if (more === undefined || more.size === 0) return s;
      return { ...s, withheld: new Set([...(s.withheld ?? []), ...more]) };
    }),
    sourceFile,
    nodeOf,
    diagnostics,
  );
  for (const s of inherited) {
    checkLocationSlots(
      diagnostics,
      sourceFile,
      nodeOf.get(s.decl.name),
      s.decl.name,
      s.decl.fields,
    );
  }
  checkOverrideKinds(sourceFile, diagnostics);
  return refuseStructCycles(
    withTaggedUnions(
      withContractSets(
        withUnimplementedAbstracts(
          promoteClassValues(inherited, sourceFile),
          sourceFile,
          diagnostics,
        ),
        sourceFile,
      ),
      sourceFile,
    ),
    candidates,
    reachable,
    nodeOf,
    sourceFile,
    diagnostics,
  );
}
