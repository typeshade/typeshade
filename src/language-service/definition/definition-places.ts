import type { Node } from 'typescript/ast';
import type { ProgramView } from '../session/program-view.js';
import type { DefinitionPlace } from '../hover/types.js';
import { definitionSitesOf } from './definition-sites.js';

export function definitionPlacesOf(view: ProgramView, node: Node): readonly DefinitionPlace[] {
  return definitionSitesOf(view, node).map((site) => ({
    fileName: view.paths.uriOf(site.path),
    start: site.start,
    length: site.length,
  }));
}
