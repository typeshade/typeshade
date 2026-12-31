import type { ModuleResolutionEntry, ModuleResolutionSpec } from 'typescript/sync';
import type { ProjectedInsertions } from '../../compiler/ts/abstract-const/projected-readers.js';
import type { Projection } from '../projection.js';
import { vectorTypeArgumentsAsShortNames } from '../projection/vector-type-arguments.js';
import { closureOf, type ImportClosure } from './import-closure.js';
import type { ImportSpecifierCache } from './import-specifier-cache.js';
import { packageIdOf } from './package-identity.js';
import type { PlainReads } from './plain-reads.js';
import { AMBIENT_LIB_URI, type ProgramPaths } from './program-paths.js';
import type { Projections } from './projections.js';
import type { Workspace } from './workspace.js';

export interface ProgramPlan {
  readonly generation: number;
  readonly closure: ImportClosure;
  readonly files: ReadonlyMap<string, string>;
  readonly roots: readonly string[];
  readonly resolutions: ModuleResolutionSpec;
  readonly resolutionsKey: string;
  programTextOf(uri: string): string | undefined;
  projectionOf(uri: string): Projection | undefined;
  readonly insertionsOf: ProjectedInsertions;
}

export interface PlanInputs {
  readonly workspace: Workspace;
  readonly specifiers: ImportSpecifierCache;
  readonly plain: PlainReads;
  readonly projections: Projections;
  readonly paths: ProgramPaths;
}

function resolutionEntries(
  { workspace, paths }: PlanInputs,
  closure: ImportClosure,
): ModuleResolutionEntry[] {
  const entries = new Map<string, ModuleResolutionEntry>();
  for (const uri of closure.uris) {
    const containingDirectory = paths.directoryOf(paths.programPathOf(uri));
    for (const edge of closure.edgesOf(uri)) {
      if (!edge.readable) continue;
      const packageId = packageIdOf(edge.uri, workspace.manifests.read);
      entries.set(`${containingDirectory}\0${edge.specifier}`, {
        moduleName: edge.specifier,
        containingDirectory,
        result: {
          resolvedFileName: paths.programPathOf(edge.uri),
          ...(packageId === undefined ? {} : { packageId }),
        },
      });
    }
  }
  return [...entries.values()];
}

export function planProgram(inputs: PlanInputs): ProgramPlan {
  const { workspace, specifiers, plain, projections, paths } = inputs;
  const closure = closureOf(workspace, specifiers, plain);
  const lookups = new Map<string, Projection | undefined>(
    [...new Set([...workspace.store.uris(), ...closure.uris])].map((uri) => [
      uri,
      projections.projectionOf(uri, closure),
    ]),
  );
  const texts = new Map<string, string>();
  for (const uri of closure.uris) {
    const projected = lookups.get(uri)?.projected ?? workspace.textOf(uri);
    if (projected !== undefined) texts.set(uri, vectorTypeArgumentsAsShortNames(projected));
  }
  texts.set(AMBIENT_LIB_URI, workspace.ambientLib);
  const resolutions: ModuleResolutionSpec = {
    fallback: 'unresolved',
    entries: resolutionEntries(inputs, closure),
  };
  return {
    generation: workspace.store.generation,
    closure,
    files: new Map([...texts].map(([uri, text]) => [paths.programPathOf(uri), text])),
    roots: [AMBIENT_LIB_URI, ...closure.uris].map((uri) => paths.programPathOf(uri)),
    resolutions,
    resolutionsKey: JSON.stringify(resolutions),
    programTextOf: (uri) => texts.get(uri),
    projectionOf: (uri) => lookups.get(uri),
    insertionsOf: (uri) => {
      const projection = lookups.get(uri);
      return (
        projection && {
          starts: projection.insertionStarts(),
          lengths: projection.insertionLengths(),
        }
      );
    },
  };
}
