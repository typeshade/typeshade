import type { ClassLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import { isPropertyAccessExpression, isPropertyDeclaration } from 'typescript/ast/is';
import { bodiesOf } from '../../class-names/class-bodies.js';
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
import { bodyName, nameOf } from './early-fields.js';
import {
  declarationIn,
  declarationInBody,
  givesNoValue,
  isAbstractIn,
} from './field-declaration.js';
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

function valueAbove(
  chain: ClassChain,
  level: number,
  body: ClassLikeDeclaration,
  field: string,
): string | undefined {
  const bodies = bodiesOf(chain[level]!);
  const mixin = bodies
    .slice(bodies.indexOf(body) + 1)
    .find((lower) => declarationInBody(lower, emittedMemberName(field))?.initializer !== undefined);
  if (mixin !== undefined) return bodyName(chain[level]!, mixin);
  const above = chain.find(
    (cls, i) =>
      i > level &&
      !isAbstractIn(cls, field) &&
      declaredFieldsOf(cls).some((f) => f.name === field) &&
      (givesValue(cls, field) || writesWhileBuilt(chain, i, field)),
  );
  return above && nameOf(above);
}

export function reportRedeclaredFields(
  chain: ClassChain,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  reported: Set<string>,
): void {
  for (const [level, cls] of chain.entries()) {
    for (const member of bodiesOf(cls).flatMap((body) =>
      body.members.filter(isPropertyDeclaration),
    )) {
      const field = writtenMemberName(member.name);
      if (field === undefined || isPrivateName(field) || !givesNoValue(member)) continue;
      if (declarationIn(cls, field) !== member) continue;
      const above = valueAbove(chain, level, member.parent as ClassLikeDeclaration, field);
      const key = `redeclared:${member.pos}`;
      if (above === undefined || reported.has(key)) continue;
      const below = chain.slice(0, level + 1);
      const isSet = below.some(
        (c, i) =>
          declarationIn(c, emittedMemberName(field))?.initializer !== undefined ||
          c.members?.paramProps.includes(field) === true ||
          setsInConstructor(chain, i, field),
      );
      if (isSet) continue;
      reported.add(key);
      const [own, base] = [bodyName(cls, member.parent as ClassLikeDeclaration), above];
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
