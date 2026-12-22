import type { ClassDeclaration, Identifier } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { holdsFunction } from '../class-names/method-shape.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import type { StructInstance } from '../generic-structs.js';
import { namespaceMemberName } from '../namespaces.js';
import { collectClassInstance } from './class-instance.js';
import { checkClassMemberShapes } from './class-member-check.js';
import type { CollectionState } from './collection-state.js';
import { checkUncollectedIo } from './entry-io.js';

export function collectClassStatement(
  state: CollectionState,
  stmt: ClassDeclaration,
  prefix: string,
): void {
  const name = stmt.name;
  if (!name) return;
  const { sourceFile, diagnostics, genericParams, instances } = state;
  checkClassMemberShapes(state, stmt);
  const written = prefix === '' ? name.text : namespaceMemberName(prefix, name.text);
  const cases: readonly StructInstance[] = genericParams.has(written)
    ? (instances.get(written) ?? [])
    : [{ name: written, binding: undefined }];
  if (cases.length === 0) {
    const parameters = new Set((stmt.typeParameters ?? []).map((p) => p.name.text));
    for (const member of stmt.members) {
      if (isPropertyDeclaration(member) && !isStaticMember(member) && !holdsFunction(member)) {
        checkUncollectedIo(member, sourceFile, diagnostics, parameters);
      }
    }
  }
  for (const instance of cases) {
    collectClassInstance(
      state,
      stmt as ClassDeclaration & { name: Identifier },
      written,
      instance,
      instance === cases[0],
    );
  }
}
