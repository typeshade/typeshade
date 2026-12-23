import type { StructDecl } from './nodes.js';

const madeByTheCompiler = new WeakSet<StructDecl>();

export function compilerStruct(decl: StructDecl): StructDecl {
  madeByTheCompiler.add(decl);
  return decl;
}

export const isCompilerStruct = (decl: StructDecl): boolean => madeByTheCompiler.has(decl);

export const markedAs = (source: StructDecl, rebuilt: StructDecl): StructDecl =>
  isCompilerStruct(source) ? compilerStruct(rebuilt) : rebuilt;
