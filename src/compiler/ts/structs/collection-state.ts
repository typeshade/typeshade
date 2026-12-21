import type { ts } from '../api/index.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { DeclaredSymbolSink } from '../symbols.js';
import type { CollectedStruct } from '../struct-model.js';
import type { StructInstance } from '../generic-structs.js';

export type CollectionState = {
  readonly sourceFile: ts.SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly symbols: DeclaredSymbolSink | undefined;
  readonly genericParams: ReadonlyMap<string, unknown>;
  readonly instances: ReadonlyMap<string, readonly StructInstance[]>;
  readonly out: CollectedStruct[];
  readonly declared: Set<string>;
  readonly nodeOf: Map<string, ts.Node>;
  readonly said: Set<ts.Node>;
  readonly checked: Set<ts.ClassLikeDeclaration>;
  readonly refusedFunctions: Map<string, ReadonlySet<string>>;
};
