// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { LoweringScope } from '../context.js';
import type { CollectedStruct } from '../struct-model.js';
import { emittedStructDecls } from '../structs.js';

export function setClassTables(scope: LoweringScope, structs: readonly CollectedStruct[]): void {
  scope.setClassStructs(structs);
  scope.setBases(new Map(structs.filter((s) => s.bases).map((s) => [s.decl.name, s.bases!])));
  scope.setStaticHolders(
    new Map(structs.flatMap((s) => (s.staticHolder ? [[s.decl.name, s.staticHolder]] : []))),
  );
}

export function setModuleClasses(scope: LoweringScope, structs: readonly CollectedStruct[]): void {
  scope.setStructs(emittedStructDecls(structs));
  setClassTables(scope, structs);
}
