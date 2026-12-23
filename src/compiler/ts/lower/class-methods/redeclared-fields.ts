import type { Node, SourceFile } from 'typescript/ast';
import { isPropertyAccessExpression, isPropertyDeclaration } from 'typescript/ast/is';
import {
  emittedMemberName,
  isPrivateName,
  writtenMemberName,
} from '../../class-names/member-names.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import { memberUses } from './accessed-member.js';
import { constructorReach, type ClassChain } from './constructor-reach.js';
import { nameOf } from './early-fields.js';
import { isAbstractIn, isDeclaredWithoutValue } from './field-declaration.js';
import { pushDiag } from './push-diag.js';

const givesValue = (cls: CollectedStruct, field: string): boolean =>
  cls.members?.fieldInits.some((f) => f.name === emittedMemberName(field)) === true ||
  cls.members?.paramProps.includes(field) === true;

function writesWhileBuilt(chain: ClassChain, level: number, field: string): boolean {
  let found = false;
  const visit = (n: Node): void => {
    found ||=
      isPropertyAccessExpression(n) && n.name.text === field && memberUses(n).includes('set');
    if (!found) n.forEachChild(visit);
  };
  const { members } = constructorReach(chain, level, new Set());
  for (const n of [chain[level]!.members?.ctor, ...members.map((m) => m.node)]) {
    if (n !== undefined) visit(n);
  }
  return found;
}

const setsInConstructor = (chain: ClassChain, level: number, field: string): boolean =>
  constructorReach(chain, level, new Set(), new Set([field])).assigned.has(field);

function valueAbove(chain: ClassChain, level: number, field: string): CollectedStruct | undefined {
  return chain.find(
    (cls, i) =>
      i > level &&
      !isAbstractIn(cls, field) &&
      declaredFieldsOf(cls).some((f) => f.name === field) &&
      (givesValue(cls, field) || writesWhileBuilt(chain, i, field)),
  );
}

export function reportRedeclaredFields(
  chain: ClassChain,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  reported: Set<string>,
): void {
  for (const [level, cls] of chain.entries()) {
    for (const member of cls.classNode?.members.filter(isPropertyDeclaration) ?? []) {
      const field = writtenMemberName(member.name);
      if (field === undefined || isPrivateName(field) || !isDeclaredWithoutValue(cls, field)) {
        continue;
      }
      const above = valueAbove(chain, level, field);
      const key = `redeclared:${member.pos}`;
      if (above === undefined || reported.has(key)) continue;
      const below = chain.slice(0, level + 1);
      const isSet = below.some(
        (c, i) => givesValue(c, field) || setsInConstructor(chain, i, field),
      );
      if (isSet) continue;
      reported.add(key);
      const [own, base] = [nameOf(cls), nameOf(above)];
      pushDiag(
        diagnostics,
        sourceFile,
        member.name,
        `"${own}" declares "${field}" again with no value, so JavaScript sets the field to ` +
          `undefined after the constructor of "${base}" ran. To keep the value of "${base}", ` +
          `remove this declaration or write "declare" before it. To replace it, give "${field}" a ` +
          `value here or in the constructor of "${own}".`,
      );
    }
  }
}
