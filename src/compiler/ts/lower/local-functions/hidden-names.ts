import type { FuncDecl } from '../../../../core/ir/nodes.js';

type CalleeTable = ReadonlyMap<string, FuncDecl>;

const moduleValues = new WeakMap<CalleeTable, ReadonlySet<string>>();

export function recordModuleValues(
  callees: CalleeTable,
  declared: readonly (readonly { readonly name: string }[])[],
): void {
  moduleValues.set(callees, new Set(declared.flat().map((d) => d.name)));
}

export function hiddenNames(
  params: readonly { readonly name: string }[],
  callees: CalleeTable,
): (base: string) => string {
  const taken = new Set([...params.map((p) => p.name), 'self_']);
  const values = moduleValues.get(callees);
  return (base) => {
    let name = base;
    for (let n = 1; taken.has(name) || values?.has(name) === true; n++) {
      name = `${base}_${String(n)}`;
    }
    taken.add(name);
    return name;
  };
}
