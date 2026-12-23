import type { Declaration } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import { AMBIENT_PROGRAM_PATH } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';

export function declarationsOf(view: ProgramView, symbol: Symbol): readonly Declaration[] {
  return symbol.declarations.flatMap((handle) => handle.resolve(view.project) ?? []);
}

export const isAmbientDeclaration = (declaration: Declaration): boolean =>
  declaration.getSourceFile().fileName === AMBIENT_PROGRAM_PATH;

export function ambientDeclarationsOf(
  view: ProgramView,
  symbol: Symbol,
): readonly Declaration[] | undefined {
  const declarations = declarationsOf(view, symbol);
  return declarations.length > 0 && declarations.every(isAmbientDeclaration)
    ? declarations
    : undefined;
}
