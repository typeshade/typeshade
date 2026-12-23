import { isInterfaceDeclaration } from 'typescript/ast/is';
import type { Declaration, Node } from 'typescript/ast';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import { AMBIENT_PROGRAM_PATH } from '../session/program-paths.js';
import type { ProgramView } from '../session/program-view.js';
import { pickPartsAt } from './swizzle-picks.js';

const PICK_HELPER = 'VecSwizzles';

export function isPickHelper(name: string, symbol: Symbol | undefined): boolean {
  return (
    name === PICK_HELPER &&
    symbol !== undefined &&
    symbol.declarations.every((handle) => handle.path === AMBIENT_PROGRAM_PATH)
  );
}

export function vectorDeclarationOf(view: ProgramView, vector: string): Declaration | undefined {
  const symbol = view.checker.resolveName(vector, SymbolFlags.Interface);
  return symbol?.declarations
    .filter((handle) => handle.path === AMBIENT_PROGRAM_PATH)
    .map((handle) => handle.resolve(view.project))
    .find((declaration) => declaration !== undefined && isInterfaceDeclaration(declaration));
}

export function pickDeclarationsAt(view: ProgramView, node: Node): readonly Declaration[] {
  const declarations = pickPartsAt(view, node).flatMap(({ vector, property }) => [
    ...(vector === undefined ? [] : [vectorDeclarationOf(view, vector)]),
    ...property.declarations.map((handle) => handle.resolve(view.project)),
  ]);
  return [...new Set(declarations.filter((declaration) => declaration !== undefined))];
}
