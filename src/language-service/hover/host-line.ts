import { SymbolFlags } from 'typescript/sync';
import { isHostDeclaration } from '../../compiler/ts/host-functions/declaration.js';
import { isHostGlobalDeclaration } from '../../compiler/ts/host-functions/global-declaration.js';
import type { QuickSymbol } from '../quick-info/quick-info.js';
import type { ProgramView } from '../session/program-view.js';

export function hostSuppliedLines(view: ProgramView, found: QuickSymbol): readonly string[] {
  const { symbol } = found;
  if (symbol === undefined) return [];
  const declarations =
    (symbol.flags & SymbolFlags.Alias) === 0
      ? found.declarations
      : view.checker
          .getAliasedSymbol(symbol)
          .declarations.flatMap((h) => h.resolve(view.project) ?? []);
  return declarations.some((d) => isHostDeclaration(d) || isHostGlobalDeclaration(d))
    ? ['supplied by the host']
    : [];
}
