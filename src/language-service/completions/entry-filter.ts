import { LANE_FAMILIES, SWIZZLE_NAME } from '../../core/ir/lanes.js';
import type { SourceFile } from 'typescript/ast';
import { isIdentifierText } from 'typescript/ast/scanner';
import { SymbolFlags } from 'typescript/sync';
import type { CompletionEntry } from 'typescript/sync';
import { isGpuBrandedType } from '../diagnostics/gpu-brand.js';
import type { ProgramView } from '../session/program-view.js';
import { isPickHelper } from '../swizzle/vector-declarations.js';
import { receiverAt } from './member-receiver.js';

const LISTED_SWIZZLES: ReadonlySet<string> = new Set(
  LANE_FAMILIES.flatMap((letters) => [
    ...letters,
    letters.slice(0, 2),
    letters.slice(0, 3),
    letters,
  ]),
);

// Why: 7.1 adds the names inside computed keys (`[vecTag]`, `[Symbol.iterator]`) to a member list as globals, with this sort text.
const GLOBALS_OR_KEYWORDS_SORT = '15';

export function labelOf(entry: CompletionEntry): string {
  const optional = ((entry.symbol?.flags ?? 0) & SymbolFlags.Optional) !== 0;
  return optional && entry.name.endsWith('?') ? entry.name.slice(0, -1) : entry.name;
}

// Why: 7.1 lists the members of the enclosing class, static and instance, in the scope of a method body, and the 5.6 service did not.
function isClassMember(entry: CompletionEntry): boolean {
  const flags = entry.symbol?.flags ?? 0;
  const member = (flags & (SymbolFlags.ClassMember | SymbolFlags.Prototype)) !== 0;
  return member && (flags & SymbolFlags.Transient) === 0;
}

function isTypeParameterBeingDeclared(
  view: ProgramView,
  entry: CompletionEntry,
  offset: number,
): boolean {
  const symbol = entry.symbol;
  if (symbol === undefined || (symbol.flags & SymbolFlags.TypeParameter) === 0) return false;
  return symbol.declarations.some((handle) => {
    const declaration = handle.resolve(view.project);
    return declaration !== undefined && declaration.pos <= offset && offset <= declaration.end;
  });
}

export function completionEntryFilter(
  view: ProgramView,
  sourceFile: SourceFile,
  offset: number,
  dropsClassMembers: boolean,
): (entry: CompletionEntry) => boolean {
  const receiver = receiverAt(sourceFile, offset);
  if (receiver === undefined) {
    return (entry) =>
      (!dropsClassMembers || !isClassMember(entry)) &&
      !isPickHelper(entry.name, entry.symbol) &&
      !isTypeParameterBeingDeclared(view, entry, offset);
  }
  const completesVectorMembers = isGpuBrandedType(view.checker.getTypeAtLocation(receiver));
  return (entry) =>
    entry.sortText !== GLOBALS_OR_KEYWORDS_SORT &&
    isIdentifierText(labelOf(entry).replace(/^#/, '')) &&
    (!completesVectorMembers || !SWIZZLE_NAME.test(entry.name) || LISTED_SWIZZLES.has(entry.name));
}
