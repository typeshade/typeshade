import type { SourceFile } from 'typescript/ast';
import { isMethodDeclaration, isPropertyDeclaration } from 'typescript/ast/is';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { bodiesOf } from '../class-names/class-bodies.js';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { nearestStatic } from '../class-names/static-member.js';
import { methodFnName } from '../joined-names.js';
import { ancestorsOf } from '../lower/class-methods/super-refs.js';
import type { CollectedStruct } from '../struct-model.js';
import { isStaticArrow } from '../structs/field-function.js';
import { writtenUnder } from '../syntax/written-under.js';
import { noteHolder } from './static-holders.js';

export function shareInheritedArrows(
  sourceFile: SourceFile,
  callees: Map<string, FuncDecl>,
  structs: readonly CollectedStruct[],
): void {
  const byName = new Map(structs.map((s) => [s.decl.name, s]));
  for (const struct of structs) {
    const own = struct.decl.name;
    const chain = [struct, ...ancestorsOf(own, byName)];
    for (const owner of chain) {
      for (const member of bodiesOf(owner).flatMap((body) => [...body.members])) {
        if (!isMethodDeclaration(member) && !isPropertyDeclaration(member)) continue;
        if (!isStaticMember(member)) continue;
        const written = writtenMemberName(member.name);
        if (written === undefined || nearestStatic(chain, written)?.body !== member.parent) {
          continue;
        }
        if (owner === struct || !isPropertyDeclaration(member)) continue;
        if (member.initializer === undefined || !isStaticArrow(writtenUnder(member.initializer))) {
          continue;
        }
        const emitted = emittedMemberName(written);
        const target = callees.get(
          methodFnName(sourceFile, owner.staticHolder ?? owner.decl.name, emitted),
        );
        const alias = methodFnName(sourceFile, own, emitted);
        if (target === undefined || callees.has(alias)) continue;
        callees.set(alias, target);
        noteHolder(sourceFile, alias, { owner: own });
      }
    }
  }
}
