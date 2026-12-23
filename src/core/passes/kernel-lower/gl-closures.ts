import type { BindingDecl, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import { lowerGlobalPlaceArguments } from '../../backends/glsl-global-places.js';

export function functionsReadingArrays(
  m: ModuleDecl,
  entry: FuncDecl,
  arrays: FuncDecl['params'],
  spelled: ReadonlyMap<string, string>,
): readonly FuncDecl[] {
  return lowerGlobalPlaceArguments({
    ...m,
    bindings: arrays.map((p, k): BindingDecl => ({
      group: 0,
      binding: k,
      name: spelled.get(p.name) ?? p.name,
      space: 'storage',
      access: 'read',
      type: p.type,
    })),
    funcs: [...m.funcs.filter((x) => x.kernel !== true && x.stage === undefined), entry],
  }).funcs;
}
