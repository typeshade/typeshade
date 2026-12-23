import type { SourceFile } from 'typescript/ast';
import type { ExternFnDecl, FuncDecl } from '../../../core/ir/nodes.js';

const STUBS = new WeakSet<FuncDecl>();
const OF_FILE = new WeakMap<SourceFile, readonly ExternFnDecl[]>();
const OF_FUNCS = new WeakMap<readonly FuncDecl[], readonly ExternFnDecl[]>();

export const markHostStub = (stub: FuncDecl): void => void STUBS.add(stub);

export const isHostStub = (decl: FuncDecl): boolean => STUBS.has(decl);

export const recordHostDecls = (sf: SourceFile, externs: readonly ExternFnDecl[]): void =>
  void OF_FILE.set(sf, externs);

export const hostDeclsOf = (sf: SourceFile): readonly ExternFnDecl[] => OF_FILE.get(sf) ?? [];

const RENAMED = new WeakMap<SourceFile, ReadonlyMap<string, string>>();

export const recordRenamed = (sf: SourceFile, authored: ReadonlyMap<string, string>): void =>
  void RENAMED.set(sf, authored);

export const renamedOf = (sf: SourceFile): ReadonlyMap<string, string> =>
  RENAMED.get(sf) ?? new Map();

export function carryHostDecls(sf: SourceFile, funcs: readonly FuncDecl[]): ExternPart {
  const externs = OF_FILE.get(sf) ?? [];
  if (externs.length > 0) OF_FUNCS.set(funcs, externs);
  return externPartOf(funcs);
}

export interface ExternPart {
  readonly externs?: readonly ExternFnDecl[];
}

export function externPartOf(funcs: readonly FuncDecl[]): ExternPart {
  const externs = OF_FUNCS.get(funcs);
  return externs === undefined ? {} : { externs };
}

// Why: no identifier of TypeScript, WGSL or GLSL holds U+2063, so a key meets no authored or compiler-made name.
const MARK = '\u2063';

export const hostKey = (name: string): string => `${name}${MARK}`;

export const withoutHostMark = (name: string): string => name.replaceAll(MARK, '');

export const calleeNamed = (
  callees: ReadonlyMap<string, FuncDecl>,
  name: string,
): FuncDecl | undefined => callees.get(hostKey(name)) ?? callees.get(name);

export function unmarkHostNames(diagnostics: { message: string }[]): void {
  for (const d of diagnostics) d.message = withoutHostMark(d.message);
}
