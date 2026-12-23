import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { isExternFn, type ExternDecl } from '../../../core/ir/host-functions.js';

const STUBS = new WeakSet<FuncDecl>();
const OF_FILE = new WeakMap<SourceFile, readonly ExternDecl[]>();

export const markHostStub = (stub: FuncDecl): void => void STUBS.add(stub);

export const isHostStub = (decl: FuncDecl): boolean => STUBS.has(decl);

export const recordHostDecls = (sf: SourceFile, externs: readonly ExternDecl[]): void =>
  void OF_FILE.set(sf, externs);

export const hostDeclsOf = (sf: SourceFile): readonly ExternDecl[] => OF_FILE.get(sf) ?? [];

const RENAMED = new WeakMap<SourceFile, ReadonlyMap<string, string>>();

export const recordRenamed = (sf: SourceFile, authored: ReadonlyMap<string, string>): void =>
  void RENAMED.set(sf, authored);

export const renamedOf = (sf: SourceFile): ReadonlyMap<string, string> =>
  RENAMED.get(sf) ?? new Map();

export interface HostGlobal {
  readonly name: string;
  readonly key: string;
  readonly type: ShaderType;
}

export const hostGlobalsOf = (sf: SourceFile): readonly HostGlobal[] =>
  hostDeclsOf(sf).flatMap((d) =>
    isExternFn(d) ? [] : [{ name: renamedOf(sf).get(d.name) ?? d.name, key: d.name, type: d.type }],
  );

export interface ExternPart {
  readonly externs?: NonNullable<ModuleDecl['externs']>;
}

export function externsOf(sf: SourceFile): ExternPart {
  const externs = hostDeclsOf(sf);
  return externs.length === 0 ? {} : { externs };
}

export const externPartOf = ({ externs }: ExternPart): ExternPart =>
  externs === undefined ? {} : { externs };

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
