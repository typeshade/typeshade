import type { Node, SourceFile } from 'typescript/ast';
import { findAncestor, isClassLikeDeclaration, isPropertyDeclaration } from 'typescript/ast/is';
import { bodiesOf } from '../../class-names/class-bodies.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { fieldOf, isFieldFunction, memberNameOf } from '../../structs/field-function.js';
import { constructorReach, type ClassChain } from './constructor-reach.js';
import { bodyName } from './early-fields.js';
import { memberFunctionsOf } from './member-lookup.js';
import { pushDiag } from './push-diag.js';

interface Place {
  readonly step: number;
  readonly at: number;
}

const comesLater = (a: Place, b: Place): boolean =>
  a.step === b.step ? a.at > b.at : a.step > b.step;

function placeOf(cls: CollectedStruct, node: Node): Place {
  const bodies = bodiesOf(cls);
  const body = findAncestor(node, isClassLikeDeclaration);
  const isField = isPropertyDeclaration(node);
  return {
    step: bodies.length - bodies.findIndex((b) => b === body),
    at: isField ? node.pos : Infinity,
  };
}

export function reportUnreadyFunctions(
  chain: ClassChain,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  reported: Set<string>,
): void {
  for (const [level, cls] of chain.entries()) {
    const holds = memberFunctionsOf(cls).some((m) => isFieldFunction(m) && !isStaticMember(m));
    if (!holds) continue;
    const { fieldInits = [], ctor } = cls.members ?? {};
    const running = [
      ...fieldInits.map(({ init }) => ({
        body: init as Node,
        place: placeOf(cls, findAncestor(init, isPropertyDeclaration) ?? init),
      })),
      ...(ctor?.body === undefined ? [] : [{ body: ctor.body as Node, place: placeOf(cls, ctor) }]),
    ];
    for (const { body, place } of running) {
      const { members } = constructorReach(chain, level, new Set(), new Set(), [body]);
      for (const { node, member, depth } of members) {
        if (depth !== level || !isFieldFunction(node)) continue;
        const field = fieldOf(node);
        const key = `unready:${field.pos}`;
        if (reported.has(key) || !comesLater(placeOf(cls, field), place)) continue;
        reported.add(key);
        const [by, own] = [body, field].map((n) =>
          bodyName(cls, findAncestor(n, isClassLikeDeclaration)!),
        );
        pushDiag(
          diagnostics,
          sourceFile,
          memberNameOf(node),
          `"${by}" calls "this.${member}" while the object is built, before "${own}" gives the ` +
            `field "${member}" its function. Write "${member}" as a method, "${member}(…) { … }".`,
        );
      }
    }
  }
}
