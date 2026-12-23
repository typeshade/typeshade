import type { StructDecl } from './nodes.js';

const madeByTheCompiler = new WeakSet<StructDecl>();

export function compilerStruct(decl: StructDecl): StructDecl {
  madeByTheCompiler.add(decl);
  return decl;
}

export const isCompilerStruct = (decl: StructDecl): boolean => madeByTheCompiler.has(decl);

const RESERVED_PREFIXES = ['DF64Vec', 'DF64Mat', '_Pad16_'];

export const isNamedByTheCompiler = (decl: StructDecl): boolean =>
  isCompilerStruct(decl) || RESERVED_PREFIXES.some((prefix) => decl.name.startsWith(prefix));
