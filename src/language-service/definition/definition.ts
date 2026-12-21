import { rangeForSpan } from '../positions.js';
import { AMBIENT_LIB_URI } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeLocation } from '../types.js';
import type { DefinitionSite } from './definition-site.js';
import { definitionEntriesAt } from './definition-entries.js';

export function locationOf(view: ProgramView, site: DefinitionSite): TypeshadeLocation | undefined {
  const uri = view.paths.uriOf(site.path);
  const inAmbientLib = uri === AMBIENT_LIB_URI;
  if (inAmbientLib && view.ambientLibUri === undefined) return undefined;
  const sourceFile = view.program.getSourceFile(site.path);
  if (sourceFile === undefined) return undefined;
  return {
    uri: inAmbientLib ? view.ambientLibUri! : uri,
    range: rangeForSpan(sourceFile.text, site),
  };
}

export function getDefinition(
  view: ProgramView,
  uri: string,
  offset: number,
): readonly TypeshadeLocation[] {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined) return [];
  return definitionEntriesAt(view, sourceFile, offset).flatMap(
    (site) => locationOf(view, site) ?? [],
  );
}
