import { getTouchingPropertyName, SyntaxKind } from 'typescript/ast';
import { rangeForSpan } from '../positions.js';
import { AMBIENT_LIB_URI } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeLocation } from '../types.js';
import { isDecoratorOnFunctionAt } from './decorator-target.js';
import type { DefinitionSite } from './definition-site.js';
import { definitionSitesOf } from './definition-sites.js';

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
  if (sourceFile === undefined || isDecoratorOnFunctionAt(sourceFile, offset)) return [];
  const node = getTouchingPropertyName(sourceFile, offset);
  if (node.kind === SyntaxKind.SourceFile) return [];
  return definitionSitesOf(view, node).flatMap((site) => locationOf(view, site) ?? []);
}
