// Implements: Rule 6.2 (docs/language-design.md; traced in reqs/).
import type { Declaration, SourceFile } from 'typescript/ast';
import { stageOf, type BindingDecl, type FuncDecl, type ModuleDecl } from '../../core/ir/nodes.js';
import { fnEffectsOf, fnWrites } from '../../core/passes/effects.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';
import { atomicWithin } from './lower/atomics.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import type { CompileTsSourceResult } from './source-file.js';
import type { DeclaredSymbol } from './symbols.js';
import { settleUseInference } from './use-inference.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { writtenNameOf } from './lower/declared-function.js';
import { fileRunTable } from './source-file/run-state.js';

type StorageAccess = 'read' | 'read_write';

const DECISIONS = fileRunTable<Map<string, StorageAccess>>();

export function inferredStorageAccess(sourceFile: SourceFile, name: string): StorageAccess {
  let table = DECISIONS.get(sourceFile);
  if (table === undefined) DECISIONS.set(sourceFile, (table = new Map()));
  if (!table.has(name)) table.set(name, 'read_write');
  return table.get(name)!;
}

export function settleLoweredStorageAccess(
  sourceFile: SourceFile,
  lowered: { funcs: FuncDecl[]; bindings: BindingDecl[]; symbols: DeclaredSymbol[] },
  diagnostics: readonly TsCompilerDiagnostic[],
): void {
  if (!diagnostics.some((d) => d.category === 'error')) giveSettledAccess(sourceFile, lowered);
  dropDeadStorageWriters(sourceFile, lowered.funcs, lowered.bindings);
}

function giveSettledAccess(
  sourceFile: SourceFile,
  { funcs, bindings, symbols }: Parameters<typeof settleLoweredStorageAccess>[1],
): void {
  settleStorageAccess(sourceFile, { funcs, bindings });
  const table = DECISIONS.get(sourceFile);
  if (table === undefined) return;
  for (const [i, b] of bindings.entries()) {
    const access = table.get(b.name);
    if (access !== undefined) bindings[i] = { ...b, access };
  }
  for (const [i, s] of symbols.entries()) {
    const access = s.kind === 'binding' ? table.get(s.name) : undefined;
    if (access !== undefined) symbols[i] = { ...s, mutable: access === 'read_write' };
  }
}

function dropDeadStorageWriters(
  sourceFile: SourceFile,
  funcs: FuncDecl[],
  bindings: readonly BindingDecl[],
): void {
  const readOnly = new Set<string>();
  for (const [name, access] of DECISIONS.get(sourceFile) ?? [])
    if (access === 'read') readOnly.add(name);
  const roots = funcs.filter(isRoot);
  if (readOnly.size === 0 || roots.length === 0) return;
  const module = moduleOf(funcs, bindings);
  const live = reachFrom(module, roots).fns;
  const writes = fnWrites(module);
  const dead = funcs.filter(
    (f) =>
      !live.has(f.name) && [...fnEffectsOf(f.name, writes).outside].some((n) => readOnly.has(n)),
  );
  for (const f of dead) funcs.splice(funcs.indexOf(f), 1);
}

export function isInferredStorageAccess(sourceFile: SourceFile | undefined, name: string): boolean {
  return sourceFile !== undefined && (DECISIONS.get(sourceFile)?.has(name) ?? false);
}

const moduleOf = (funcs: readonly FuncDecl[], bindings: readonly BindingDecl[]): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings,
  funcs,
  overrides: [],
  vars: [],
});

const isRoot = (f: FuncDecl): boolean => stageOf(f) !== undefined || f.kernel === true;

function writtenByRoots(
  funcs: readonly FuncDecl[],
  bindings: readonly BindingDecl[],
  roots: (f: FuncDecl) => boolean = isRoot,
) {
  const writes = fnWrites(moduleOf(funcs, bindings));
  const written = new Set<string>();
  for (const f of funcs)
    if (roots(f)) for (const n of fnEffectsOf(f.name, writes).outside) written.add(n);
  return written;
}

function settleStorageAccess(
  sourceFile: SourceFile,
  result: Pick<CompileTsSourceResult, 'funcs' | 'bindings'>,
) {
  const table = DECISIONS.get(sourceFile);
  if (table === undefined) return false;
  const written = writtenByRoots(
    result.funcs,
    result.bindings,
    result.funcs.some(isRoot) ? isRoot : () => true,
  );
  for (const b of result.bindings) if (atomicWithin(b.type) !== undefined) written.add(b.name);
  let changed = false;
  for (const [name, access] of table) {
    const decided = written.has(name) ? 'read_write' : 'read';
    if (decided !== access) changed = true;
    table.set(name, decided);
  }
  return changed;
}

export function settleInference(sourceFile: SourceFile, result: CompileTsSourceResult) {
  const numbers = settleUseInference(sourceFile);
  if (numbers) {
    const table = DECISIONS.get(sourceFile);
    if (table !== undefined) for (const name of table.keys()) table.set(name, 'read_write');
    return true;
  }
  return settleStorageAccess(sourceFile, result);
}

export function checkVertexReadsWritten(
  funcs: readonly FuncDecl[],
  bindings: readonly BindingDecl[],
  nodeByName: ReadonlyMap<string, Declaration>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const elsewhere = writtenByRoots(funcs, bindings, (f) => isRoot(f) && stageOf(f) !== 'vertex');
  const module = moduleOf(funcs, bindings);
  const writes = fnWrites(module);
  for (const entry of funcs.filter((f) => stageOf(f) === 'vertex')) {
    const anchor = writtenNameOf(nodeByName.get(entry.name));
    if (anchor === undefined) continue;
    const own = fnEffectsOf(entry.name, writes).outside;
    for (const name of reachFrom(module, [entry]).bindings) {
      if (bindings.find((b) => b.name === name)?.space !== 'storage') continue;
      const binding = bindings.find((b) => b.name === name);
      if (own.has(name) && atomicWithin(binding!.type) === undefined) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            anchor,
            `WebGPU allows no writable storage buffer in the vertex stage, and the vertex entry ` +
              `"${entry.name}" writes "${name}": write it from a compute or fragment entry, or ` +
              `give the vertex stage a separate binding.`,
            TS_CODES.UNSUPPORTED,
          ),
        );
      } else if (elsewhere.has(name)) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            anchor,
            `WebGPU allows no writable storage buffer in the vertex stage, and the module writes ` +
              `"${name}" that the vertex entry "${entry.name}" reads: give the vertex stage a ` +
              `separate binding, or declare "${name}" readonly and write nothing to it.`,
            TS_CODES.UNSUPPORTED,
          ),
        );
      } else if (
        binding?.access === 'read_write' &&
        atomicWithin(binding.type) === undefined &&
        !isInferredStorageAccess(sourceFile, name)
      ) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            anchor,
            `WebGPU allows no writable storage buffer in the vertex stage, and "${name}" is ` +
              `declared "read_write" while the vertex entry "${entry.name}" reads it: remove the ` +
              `"read_write" argument from "${name}", or give the vertex stage a separate binding.`,
            TS_CODES.UNSUPPORTED,
          ),
        );
      }
    }
  }
}
