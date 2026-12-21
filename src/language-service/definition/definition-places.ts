import type { Node } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import type { DefinitionPlace } from '../hover/types.js';
import { definitionSitesOf } from './definition-sites.js';

export function definitionPlacesOf(
  view: ProgramView,
  node: Node,
  located?: Symbol,
): readonly DefinitionPlace[] {
  return definitionSitesOf(view, node, located).map((site) => ({
    fileName: view.paths.uriOf(site.path),
    start: site.start,
    length: site.length,
  }));
}
