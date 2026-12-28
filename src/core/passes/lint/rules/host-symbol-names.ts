import { authoredOf } from '../../../host-spelling.js';
import type { LintRule } from '../engine.js';

export const hostSymbolNames: LintRule = {
  id: 'host-symbol-names',
  description: 'a host symbol shares its name with another declaration of the module',
  severity: 'error',
  category: 'correctness',
  create: (ctx) => ({
    Module(m) {
      const declared = new Map<string, string>();
      const kinds = [
        ['function', m.funcs],
        ['constant', m.consts],
        ['module variable', m.vars ?? []],
        ['struct', m.structs],
        ['binding', m.bindings],
        ['override', m.overrides ?? []],
      ] as const;
      for (const [kind, decls] of kinds) for (const d of decls) declared.set(d.name, kind);
      const host = new Set<string>();
      for (const x of m.externs ?? []) {
        const name = authoredOf(x.name);
        const kind = host.has(name) ? 'host symbol' : declared.get(name);
        host.add(name);
        if (kind !== undefined) {
          ctx.report(
            `"${name}" names a host symbol and also a ${kind} of the module; the host's name cannot change, so rename the ${kind}`,
          );
        }
      }
    },
  }),
};
