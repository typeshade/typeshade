// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

import type { ModuleDecl } from './ir/index.js';
import { stageOf } from './ir/index.js';

export interface SharedNames {
  readonly besideFunction: ReadonlySet<string>;
  readonly besideStruct: ReadonlySet<string>;
  readonly besideValue: ReadonlySet<string>;
}

export function sharedNames(
  m: ModuleDecl,
  target: 'wgsl' | 'glsl',
  hostStructs: ReadonlySet<string>,
): SharedNames {
  const entries = m.funcs
    .filter((f) => target === 'wgsl' && stageOf(f) !== undefined)
    .map((f) => f.name);
  const hostBindings = m.bindings.filter((b) => b.owner === 'host').map((b) => b.name);
  const values = [
    ...m.consts.map((c) => c.name),
    ...(m.vars ?? []).map((v) => v.name),
    ...(m.overrides ?? []).map((o) => o.name),
    ...hostBindings,
  ];
  return {
    besideValue: new Set([...entries, ...hostStructs, ...hostBindings]),
    besideStruct: new Set([...entries, ...values]),
    besideFunction: new Set([...values, ...m.structs.map((s) => s.name)]),
  };
}
