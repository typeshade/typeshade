import type { Node } from 'typescript/ast';
import { SymbolFlags, type Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';

export function effectiveFlagsOf(view: ProgramView, symbol: Symbol, at: Node): SymbolFlags {
  const { flags } = symbol;
  if (!(flags & SymbolFlags.Property) || !(flags & SymbolFlags.Transient)) return flags;
  const written = view.checker
    .getRootSymbols(symbol)
    .some((root) => root.flags & (SymbolFlags.PropertyOrAccessor | SymbolFlags.Variable));
  if (written) return flags;
  const callable =
    view.checker.getTypeOfSymbolAtLocation(symbol, at).getCallSignatures().length > 0;
  return callable ? (flags & ~SymbolFlags.Property) | SymbolFlags.Method : flags;
}
