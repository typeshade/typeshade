import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { FileFunctions } from '../../file-functions.js';
import { askedByNone, askersOf } from '../../function-askers.js';
import { classFunctionOf, type ClassFunction } from '../class-methods/model.js';
import type { DeclaredRun } from './declared-run.js';
import type { InheritedSaid } from './say-inherited.js';

function classFunctionAround(
  f: FuncDecl,
  seen: Set<FuncDecl> = new Set(),
): ClassFunction | undefined {
  if (seen.has(f)) return undefined;
  seen.add(f);
  const cf = classFunctionOf(f);
  if (cf !== undefined) return cf;
  for (const asker of askersOf(f)) {
    const around = classFunctionAround(asker, seen);
    if (around !== undefined) return around;
  }
  return undefined;
}

function writtenInItsClass(filling: readonly FuncDecl[]): boolean {
  for (const f of [...filling].reverse()) {
    const cf = classFunctionAround(f);
    if (cf !== undefined) return cf.inherited !== true;
  }
  return false;
}

export function lowerAsDeclared(
  fns: FileFunctions,
  classFns: readonly ClassFunction[],
  inherited: readonly InheritedSaid[],
  declared: DeclaredRun,
  filling: readonly FuncDecl[],
): void {
  const { instantiateMember } = fns;
  if (instantiateMember === undefined) return;
  fns.instantiateMember = (cf, node, on, argTypes, sf, diags, scope) => {
    const made = instantiateMember(cf, node, on, argTypes, sf, diags, scope);
    if (declared.running !== undefined || cf.inherited !== true) return made;
    if (!writtenInItsClass(filling)) return made;
    if (!inherited.some(({ said }) => said.some((d) => d.category === 'error'))) return made;
    const above = scope.ancestorsOf(cf.struct.decl.name);
    const declaring = classFns.find(
      (o) => o.inherited !== true && o.node === cf.node && above.includes(o.struct.decl.name),
    );
    if (declaring === undefined) return made;
    declared.lower(cf, declaring, () => {
      const copy = instantiateMember(declaring, node, on, argTypes, sf, [], scope);
      if (copy !== undefined) askedByNone(copy.decl);
    });
    return made;
  };
}
