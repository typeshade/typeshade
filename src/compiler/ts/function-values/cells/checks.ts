// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { ModifierFlags, type Declaration, type Node, type SourceFile } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { hostExportedDeclarations } from '../../host-exports.js';
import { isValueType } from '../../object-type.js';
import { functionValueNames } from '../registry.js';
import { functionValueMembers } from '../state.js';
import { indexer, sharedElsewhere, writtenName, type Indexed, type Program } from './by-index.js';
import { celledIn } from './registry.js';
import { copiedCaptures, indexedCaptures, wantIndexed } from './requests.js';
import { escapes, isWritten, writtenObjects, type Structs } from './objects.js';
import { notOneObject } from './refusals.js';
import { settleHeldCopies } from '../../object-classes/held-copies.js';
import { stillWhileHeld } from './still-while-held.js';

export function exportedNames(sourceFile: SourceFile): ReadonlySet<string> {
  return new Set(
    sourceFile.statements.flatMap((s) =>
      isFunctionDeclaration(s) &&
      s.name !== undefined &&
      (hostExportedDeclarations(sourceFile).has(s) ||
        getCombinedModifierFlags(s as Declaration) & ModifierFlags.Export)
        ? [s.name.text]
        : [],
    ),
  );
}

export function settleShared(
  sourceFile: SourceFile,
  funcs: readonly FuncDecl[],
  structs: Structs,
  diagnostics: TsCompilerDiagnostic[],
): Indexed {
  const capturing = new Set(
    [...copiedCaptures(), ...indexedCaptures()]
      .filter((c) => c.name === 'this')
      .map((c) => c.owner),
  );
  const program: Program = {
    funcs: new Map(funcs.map((f) => [f.name, f])),
    structs,
    written: writtenObjects(funcs, capturing),
    held: new Set(functionValueNames().flatMap((s) => functionValueMembers(sourceFile, s))),
    exported: exportedNames(sourceFile),
  };
  for (const copy of copiedCaptures()) {
    if (!isWritten(copy.type, program.written, structs)) continue;
    if (!stillWhileHeld(copy, program, capturing, sourceFile)) wantIndexed(sourceFile, copy);
  }
  settleHeldCopies(sourceFile, program, capturing);
  const indexed: Indexed = new Map();
  for (const capture of indexedCaptures()) {
    const why = indexer(program, indexed, capture)(capture.owner, capture.irName);
    if (why !== undefined) {
      diagnostics.push(notOneObject(sourceFile, capture.site, capture.shown, capture.name, why));
    }
  }
  if (diagnostics.some((d) => d.category === 'error')) return indexed;
  for (const f of funcs) {
    for (const celled of celledIn(f.name).values()) {
      const shown = celled.checked;
      if (shown === undefined || isValueType(celled.type)) continue;
      if (!isWritten(celled.type, program.written, structs)) continue;
      if (!escapes(program.funcs, f.name, celled.irName)) continue;
      const why = sharedElsewhere(celled.irName);
      diagnostics.push(
        notOneObject(sourceFile, celled.site as Node, shown, writtenName(celled.irName), why),
      );
    }
  }
  return indexed;
}
