import type { FileFunctions } from '../../file-functions.js';
import { askedByNone } from '../../function-askers.js';
import type { ClassFunction } from '../class-methods/model.js';
import { errorsOf } from './errors-of.js';
import type { SaidFor } from './say-inherited.js';

export function sayAsDeclared(
  fns: FileFunctions,
  classFns: readonly ClassFunction[],
  saidFor: SaidFor,
): void {
  const { instantiateMember } = fns;
  if (instantiateMember === undefined) return;
  fns.instantiateMember = (cf, node, on, argTypes, sf, diags, scope) => {
    const said = saidFor(cf);
    const before = errorsOf(said);
    const made = instantiateMember(cf, node, on, argTypes, sf, diags, scope);
    if (cf.inherited !== true || errorsOf(said) === before) return made;
    const above = scope.ancestorsOf(cf.struct.decl.name);
    const declared = classFns.find(
      (o) => o.inherited !== true && o.node === cf.node && above.includes(o.struct.decl.name),
    );
    if (declared !== undefined) {
      const copy = instantiateMember(declared, node, on, argTypes, sf, [], scope);
      if (copy !== undefined) askedByNone(copy.decl);
    }
    return made;
  };
}
