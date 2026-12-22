import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeLocation } from '../types.js';
import { isInAmbientLibrary, locationOfNode } from './node-location.js';
import { symbolReferencesAt } from './symbol-references.js';

export function getReferences(
  view: ProgramView,
  uri: string,
  offset: number,
  options?: { includeDeclaration?: boolean },
): readonly TypeshadeLocation[] {
  const includeDeclaration = options?.includeDeclaration ?? true;
  const locations: TypeshadeLocation[] = [];
  for (const { definitionName, sites } of symbolReferencesAt(view, uri, offset)) {
    for (const { node, isDeclaration } of sites) {
      if (isInAmbientLibrary(view, node) || (isDeclaration && !includeDeclaration)) continue;
      const location = locationOfNode(view, node);
      if (location !== undefined) locations.push(location);
    }
    if (
      includeDeclaration &&
      definitionName !== undefined &&
      isInAmbientLibrary(view, definitionName)
    ) {
      const location = locationOfNode(view, definitionName);
      if (location !== undefined) locations.push(location);
    }
  }
  return locations;
}
