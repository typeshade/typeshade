import { ts } from '../api/index.js';
import { structT } from '../../../core/ir/types.js';
import type { ContractMethod, ReadonlyOwner } from '../struct-model.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { noteUse } from '../diagnostic.js';
import type { StructInstance } from '../generic-structs.js';
import { pushTypeArguments } from '../generics.js';
import { recordDeclaration } from '../symbols.js';
import { addStruct } from './add-struct.js';
import type { Candidate } from './candidate.js';
import type { CollectionState } from './collection-state.js';
import { checkUncollectedIo } from './entry-io.js';
import { signatureFields } from './field-shapes.js';
import { basesOf } from './inheritance.js';
import { genericCandidateMessage } from './candidates.js';
import { diag } from './diagnostics.js';
import { checkUnusedExportedIo, exportsDeclaration } from './unused-exported-io.js';

export function noteTypeUses(
  said: readonly TsCompilerDiagnostic[],
  stmt: ts.Statement,
  name: string,
  sourceFile: ts.SourceFile,
): void {
  const uses: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (node === stmt) return;
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      node.typeName.text === name
    )
      uses.push(node);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  for (const d of said) for (const use of [...uses].reverse()) noteUse(d, use, sourceFile);
}

export function refuseGenericCandidate(
  state: CollectionState,
  stmt: ts.Statement,
  candidate: Candidate,
  refusedGenerics: ReadonlySet<string>,
): void {
  if (!refusedGenerics.has(candidate.name)) return;
  const { sourceFile, diagnostics } = state;
  const refusal = diag(sourceFile, candidate.nameNode, genericCandidateMessage(candidate));
  noteTypeUses([refusal], stmt, candidate.name, sourceFile);
  diagnostics.push(refusal);
}

export function checkUnreachableCandidate(
  state: CollectionState,
  stmt: ts.Statement,
  candidate: Candidate,
): void {
  const { sourceFile, diagnostics } = state;
  for (const member of candidate.members) {
    if (ts.isPropertySignature(member)) checkUncollectedIo(member, sourceFile, diagnostics);
  }
  if (exportsDeclaration(sourceFile, stmt, candidate.name))
    checkUnusedExportedIo(candidate, sourceFile, diagnostics);
}

export function collectSignatureStruct(
  state: CollectionState,
  stmt: ts.Statement,
  candidate: Candidate,
  instance?: StructInstance,
): void {
  const { sourceFile, diagnostics, symbols } = state;
  const name = instance?.name ?? candidate.name;
  const unbind = pushTypeArguments(instance?.binding);
  try {
    const heritage = basesOf(name, candidate.heritage, sourceFile, diagnostics);
    if (heritage === undefined) return;
    const before = diagnostics.length;
    recordDeclaration(symbols, sourceFile, candidate.nameNode, {
      name,
      kind: 'struct',
      type: structT(name),
    });
    const withheld = new Set<string>();
    const contract: ContractMethod[] = [];
    const readonlyFields = new Map<string, ReadonlyOwner>();
    addStruct(state, {
      name,
      node: candidate.nameNode,
      fields: signatureFields(
        candidate.members,
        name,
        sourceFile,
        diagnostics,
        symbols,
        withheld,
        contract,
        readonlyFields,
      ),
      contract,
      readonlyFields,
      spelling: candidate.spelling,
      before,
      bases: heritage.bases,
      withheld,
    });
    if (diagnostics.length > before)
      noteTypeUses(diagnostics.slice(before), stmt, candidate.name, sourceFile);
  } finally {
    unbind();
  }
}
