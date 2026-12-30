import type { Node, SourceFile } from 'typescript/ast';
import { isClassExpression } from 'typescript/ast/is';
import { emittedMemberName, isPrivateName } from '../../class-names/member-names.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { optionalAbsence } from '../../optional/registry.js';
import { mixinShown } from '../../mixins.js';
import { isFieldFunction, memberNameOf } from '../../structs/field-function.js';
import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import type { BaseConstructors } from './base-constructors.js';
import { constructorReach, type ClassChain, type EarlyField } from './constructor-reach.js';
import { bodyHolding } from './super-levels.js';
import { writesWhileBuilt } from './written-while-built.js';
import { pushDiag } from './push-diag.js';

export const nameOf = (cls: CollectedStruct): string => cls.classNode?.name?.text ?? cls.decl.name;

export const bodyName = (cls: CollectedStruct, body: Node): string =>
  isClassExpression(body) ? mixinShown(body) : nameOf(cls);

export function fieldOwner(chain: ClassChain, level: number, field: string): CollectedStruct {
  const emitted = emittedMemberName(field);
  const owners = chain
    .slice(0, level)
    .filter((cls) => declaredFieldsOf(cls).some((f) => f.name === emitted));
  return owners.at(-1)!;
}

function setsAfterSuper(chain: ClassChain, owner: CollectedStruct, field: string): boolean {
  const { fieldInits = [], paramProps = [], ctor } = owner.members ?? {};
  const emitted = emittedMemberName(field);
  if (fieldInits.some((f) => f.name === emitted) || paramProps.some((p) => p.name === field))
    return true;
  if (ctor?.body === undefined) return false;
  const own = constructorReach(chain, chain.indexOf(owner), new Set(), new Set([emitted]));
  const isReadFirst = own.earlyFields.some(
    (f) => emittedMemberName(f.field) === emitted && f.use === 'get' && !f.isAssigned,
  );
  return own.assigned.has(field) && !isReadFirst;
}

export const moveTheCall = (base: string, own: string): string =>
  `Move the call out of "${base}", to the constructor of "${own}" after "super(...)"`;

function readsAsItStarts(chain: ClassChain, field: string): boolean {
  const emitted = emittedMemberName(field);
  const { type } = declaredFieldsOf(chain[0]!).find((f) => f.name === emitted)!;
  if (((optionalAbsence(type) ?? 0) & 1) !== 0) return true;
  return !chain.some(
    ({ members }, level) =>
      members?.fieldInits.some((f) => f.name === emitted) === true ||
      members?.paramProps.some((p) => p.name === field) === true ||
      writesWhileBuilt(chain, level, field),
  );
}

function fieldSentence(early: EarlyField, chain: ClassChain, level: number): string | undefined {
  const { field, by, use } = early;
  if (use === 'get' && !isPrivateName(field) && readsAsItStarts(chain, field)) return undefined;
  const base = nameOf(chain[level]!);
  const owner = fieldOwner(chain, level, field);
  const own = nameOf(owner);
  const reader =
    by === undefined
      ? 'A function called here'
      : `"${bodyName(chain[by.depth]!, bodyHolding(by.node))}.${by.member}"`;
  const isPrivate = isPrivateName(field);
  const remedy = `${moveTheCall(base, own)}${isPrivate ? '' : `, or declare "${field}" in "${base}"`}.`;
  if (use === 'set' && !isPrivate) {
    return setsAfterSuper(chain, owner, field)
      ? undefined
      : `${reader} writes "this.${field}" while the constructor of "${base}" runs, and the ` +
          `declaration of "${field}" in "${own}" then sets it to undefined in JavaScript. ${remedy}`;
  }
  return !isPrivate && early.isAssigned
    ? undefined
    : `${reader} ${use === 'set' ? 'writes' : 'reads'} "this.${field}" while the constructor of ` +
        `"${base}" runs, before "${own}" gives "${field}" a value: JavaScript ` +
        `${isPrivate ? 'throws a TypeError' : 'reads undefined'} there. ${remedy}`;
}

export function reportEarlyFields(
  { chain, reachOf, runsOnTarget }: BaseConstructors,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  reported: Set<string>,
): void {
  const say = (at: Node, message: string): void => {
    const key = `early-field:${at.pos}`;
    if (reported.has(key)) return;
    reported.add(key);
    pushDiag(diagnostics, sourceFile, at, message);
  };
  for (let level = 1; level < chain.length; level++) {
    const { earlyFields, members } = reachOf(level);
    for (const early of earlyFields) {
      const message = fieldSentence(early, chain, level);
      if (message !== undefined) say(early.at, message);
    }
    if (!runsOnTarget(level)) continue;
    for (const { node, member, depth } of members) {
      if (depth >= level || !isFieldFunction(node)) continue;
      const own = nameOf(chain[depth]!);
      const base = nameOf(chain[level]!);
      say(
        memberNameOf(node),
        `The constructor of "${base}" calls "this.${member}" before "${own}" gives the field ` +
          `"${member}" its function. Write "${member}" as a method, "${member}(…) { … }".`,
      );
    }
  }
}
