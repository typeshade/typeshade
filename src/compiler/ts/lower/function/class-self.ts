import type { Node, SourceFile } from 'typescript/ast';
import { isParameterDeclaration } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ClassFunction } from '../class-methods/model.js';
import { declarationNamed } from '../closures.js';
import { literalClassByName } from '../../object-classes/registry.js';
import type { Around, LiftedThis } from '../local-functions/captures.js';

export function classSelf(cf: ClassFunction): LiftedThis | undefined {
  return cf.receiver !== undefined
    ? {
        receiver: {
          type: cf.receiver.type,
          mode: cf.receiver.mode === 'param' ? 'param' : 'inout',
          superMethods: cf.receiver.superMethods,
        },
        bindsThis: true,
        shown: cf.shown,
      }
    : cf.staticOwner !== undefined
      ? {
          staticOwner: cf.staticOwner,
          staticSuper: cf.staticSuper,
          bindsThis: true,
          shown: cf.shown,
        }
      : undefined;
}

export function classOuter(
  cf: ClassFunction,
  sourceFile: SourceFile,
  callees: ReadonlyMap<string, FuncDecl>,
): { readonly names: ReadonlyMap<string, string>; readonly around: Around } {
  const literal = literalClassByName(sourceFile, cf.struct.decl.name);
  const names = literal?.localFunctions ?? new Map<string, string>();
  const around = new Map<Node, FuncDecl>();
  for (const [name, emitted] of names) {
    const param = declarationNamed(name, literal!.node);
    const fn = callees.get(emitted);
    if (param !== undefined && isParameterDeclaration(param) && fn !== undefined)
      around.set(param, fn);
  }
  return { names, around };
}

const namesUnmadeFunction = (
  cf: ClassFunction,
  sourceFile: SourceFile,
  callees: ReadonlyMap<string, FuncDecl>,
): boolean =>
  [...classOuter(cf, sourceFile, callees).names.values()].some((name) => !callees.has(name));

export function inDependencyOrder(
  waiting: Set<ClassFunction>,
  sourceFile: SourceFile,
  callees: ReadonlyMap<string, FuncDecl>,
  take: (cf: ClassFunction) => void,
): void {
  for (let took = true; took;) {
    took = false;
    for (const cf of waiting) {
      if (namesUnmadeFunction(cf, sourceFile, callees)) continue;
      waiting.delete(cf);
      take(cf);
      took = true;
    }
  }
}
