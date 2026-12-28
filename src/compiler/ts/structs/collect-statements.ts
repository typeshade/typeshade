import type { Statement } from 'typescript/ast';
import { isClassDeclaration, isFunctionDeclaration } from 'typescript/ast/is';
import type { Candidate } from './candidate.js';
import { candidateOf } from './candidates.js';
import { declaresContractMember } from './contract-declared.js';
import { collectClassStatement } from './class-statement.js';
import { checkClassMemberShapes } from './class-member-check.js';
import { isOnlyAtOptions } from '../options-object/only-at-options.js';
import type { CollectionState } from './collection-state.js';
import { isMixinDeclaration, returnedClass } from '../mixins.js';
import { refuseNamespaceStatement } from '../namespaces.js';
import { isCollidingName } from '../type-map/refused-types.js';
import { isUnaddedVector, writesValuelessMember } from './unadded-vector.js';
import {
  checkUnreachableCandidate,
  collectSignatureStruct,
  refuseGenericCandidate,
} from './signature-struct.js';

export type StatementWalk = {
  readonly statements: readonly { stmt: Statement; prefix: string }[];
  readonly reachable: ReadonlySet<string>;
  readonly refusedGenerics: ReadonlySet<string>;
};

function collectCandidateStatement(
  state: CollectionState,
  stmt: Statement,
  prefix: string,
  candidate: Candidate,
  walk: StatementWalk,
): void {
  if (prefix !== '') {
    refuseNamespaceStatement(stmt, prefix, state.sourceFile, state.diagnostics);
    return;
  }
  if (candidate.generic && declaresContractMember(candidate.members)) {
    if (!walk.reachable.has(candidate.name)) {
      checkUnreachableCandidate(state, stmt, candidate);
      return;
    }
    for (const instance of state.instances.get(candidate.name) ?? [])
      collectSignatureStruct(state, stmt, candidate, instance);
    return;
  }
  if (candidate.generic) {
    refuseGenericCandidate(state, stmt, candidate, walk.refusedGenerics);
    return;
  }
  if (!walk.reachable.has(candidate.name) && !writesValuelessMember(stmt)) {
    checkUnreachableCandidate(state, stmt, candidate);
    return;
  }
  collectSignatureStruct(state, stmt, candidate);
}

export function collectStatements(state: CollectionState, walk: StatementWalk): void {
  for (const { stmt, prefix } of walk.statements) {
    if (isFunctionDeclaration(stmt) && isMixinDeclaration(stmt)) {
      const body = returnedClass(stmt);
      if (body !== undefined) checkClassMemberShapes(state, body);
      continue;
    }
    const candidate = candidateOf(stmt);
    const declared = candidate?.name ?? (isClassDeclaration(stmt) ? stmt.name?.text : undefined);
    if (prefix === '' && declared !== undefined && isCollidingName(state.sourceFile, declared))
      continue;
    if (prefix === '' && isUnaddedVector(state.sourceFile, stmt)) continue;
    if (candidate) {
      collectCandidateStatement(state, stmt, prefix, candidate, walk);
      continue;
    }
    if (!isClassDeclaration(stmt) || !stmt.name) continue;
    if (prefix === '' && isOnlyAtOptions(state.sourceFile, stmt.name.text)) continue;
    collectClassStatement(state, stmt, prefix);
  }
}
