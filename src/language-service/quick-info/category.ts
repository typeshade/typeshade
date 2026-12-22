import { SymbolFlags } from 'typescript/sync';
import type { Meaning } from './meaning.js';

export type SymbolCategory =
  | 'variable'
  | 'property'
  | 'accessor'
  | 'function'
  | 'method'
  | 'constructor'
  | 'class'
  | 'interface'
  | 'typeAlias'
  | 'enum'
  | 'enumMember'
  | 'module'
  | 'typeParameter'
  | 'alias';

const VALUE_ROWS: readonly (readonly [SymbolFlags, SymbolCategory])[] = [
  [SymbolFlags.Variable, 'variable'],
  [SymbolFlags.Function, 'function'],
  [SymbolFlags.Method, 'method'],
  [SymbolFlags.Property, 'property'],
  [SymbolFlags.Accessor, 'accessor'],
  [SymbolFlags.Constructor, 'constructor'],
  [SymbolFlags.Class, 'class'],
  [SymbolFlags.Enum, 'enum'],
  [SymbolFlags.EnumMember, 'enumMember'],
  [SymbolFlags.Module, 'module'],
  [SymbolFlags.Alias, 'alias'],
];

const TYPE_ROWS: readonly (readonly [SymbolFlags, SymbolCategory])[] = [
  [SymbolFlags.TypeAlias, 'typeAlias'],
  [SymbolFlags.Interface, 'interface'],
  [SymbolFlags.Class, 'class'],
  [SymbolFlags.Enum, 'enum'],
  [SymbolFlags.TypeParameter, 'typeParameter'],
  [SymbolFlags.Module, 'module'],
  [SymbolFlags.Alias, 'alias'],
];

export function categoryOf(flags: SymbolFlags, meaning: Meaning): SymbolCategory | undefined {
  const rows = meaning === 'type' ? [...TYPE_ROWS, ...VALUE_ROWS] : [...VALUE_ROWS, ...TYPE_ROWS];
  return rows.find(([mask]) => (flags & mask) !== 0)?.[1];
}
