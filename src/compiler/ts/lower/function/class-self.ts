import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ClassFunction } from '../class-methods/model.js';
import { literalClassByName } from '../../object-classes/registry.js';
import type { LiftedThis } from '../local-functions/captures.js';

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

export function classOuterNames(
  cf: ClassFunction,
  sourceFile: SourceFile,
): ReadonlyMap<string, string> {
  return literalClassByName(sourceFile, cf.struct.decl.name)?.localFunctions ?? new Map();
}

export const namesUnliftedFunctions = (
  cf: ClassFunction,
  sourceFile: SourceFile,
  callees: ReadonlyMap<string, FuncDecl>,
): boolean => [...classOuterNames(cf, sourceFile).values()].some((name) => !callees.has(name));
