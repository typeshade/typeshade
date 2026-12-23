import type { SourceFile, Statement } from 'typescript/ast';
import { isClassDeclaration } from 'typescript/ast/is';
import type { StructDecl } from '../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { aliasTargetsOf, mapTsTypeToShaderType } from './type-map.js';
import { refuseCircularAliases } from './type-map/circular-aliases.js';
import type { DeclaredSymbolSink } from './symbols.js';
import { useWrittenStructs, type StructOrigin } from './context.js';
import { genericClasses, writtenInstances, type StructInstance } from './generic-structs.js';
import { eachNamespaceStatement, namespaceMemberName } from './namespaces.js';
import type { CollectedStruct } from './struct-model.js';
import {
  collectCandidates,
  refuseGenericsOf,
  reportUnusedDuplicates,
} from './structs/candidates.js';
import { collectStatements } from './structs/collect-statements.js';
import type { CollectionState } from './structs/collection-state.js';
import { finaliseStructs } from './structs/finalise-structs.js';
import { reachableCandidates } from './structs/inheritance.js';
import { isOnlyAtOptions } from './options-object/only-at-options.js';
import { collectLiteralStructs } from './object-classes/literal-struct.js';

export const emittedStructDecls = (structs: readonly CollectedStruct[]): StructDecl[] =>
  structs.filter((s) => !s.namespace).map((s) => s.decl);

export function collectStructs(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
  contractShapes?: (declared: ReadonlySet<string>) => readonly CollectedStruct[],
): CollectedStruct[] {
  const genericParams = genericClasses(sourceFile);
  const instances = writtenInstances(
    sourceFile,
    genericParams,
    (node) => mapTsTypeToShaderType(node, sourceFile, undefined),
    diagnostics,
  );
  useWrittenStructs(classStructs(sourceFile, genericParams, instances));
  const candidates = collectCandidates(sourceFile);
  const reachable = reachableCandidates(sourceFile, candidates, aliasTargetsOf(sourceFile));
  const refusedGenerics = refuseGenericsOf(sourceFile, candidates);
  refuseCircularAliases(sourceFile, diagnostics);
  const state: CollectionState = {
    sourceFile,
    diagnostics,
    symbols,
    genericParams,
    instances,
    out: [],
    declared: new Set(),
    nodeOf: new Map(),
    said: new Set(),
    checked: new Set(),
    refusedFunctions: new Map(),
  };
  reportUnusedDuplicates(sourceFile, reachable, diagnostics);
  const statements: { stmt: Statement; prefix: string }[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    statements.push({ stmt, prefix });
  });
  collectStatements(state, { statements, reachable, refusedGenerics });
  if (contractShapes !== undefined) state.out.push(...contractShapes(state.declared));
  collectLiteralStructs(state);
  return finaliseStructs(state, candidates, reachable);
}

function classStructs(
  sourceFile: SourceFile,
  genericParams: ReadonlyMap<string, unknown>,
  instances: ReadonlyMap<string, readonly StructInstance[]>,
): StructOrigin[] {
  const out: StructOrigin[] = [];
  eachNamespaceStatement(sourceFile.statements, sourceFile, [], (stmt, prefix) => {
    if (!isClassDeclaration(stmt) || !stmt.name) return;
    if (prefix === '' && isOnlyAtOptions(sourceFile, stmt.name.text)) return;
    const written = prefix === '' ? stmt.name.text : namespaceMemberName(prefix, stmt.name.text);
    const cases: readonly StructInstance[] = genericParams.has(written)
      ? (instances.get(written) ?? [])
      : [{ name: written, binding: undefined }];
    for (const c of cases) {
      out.push({
        decl: { name: c.name },
        classNode: stmt,
        ...(c.binding !== undefined ? { binding: c.binding } : {}),
      });
    }
  });
  return out;
}
