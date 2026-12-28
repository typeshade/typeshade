import type { EmitPlugin } from './emit.js';
import type { FinishingPlugin } from './emit/plugins.js';
import { mangleModule } from './passes/mangle.js';

interface Recorded {
  readonly name: string;
  readonly emitted: string;
  readonly before: string | undefined;
}

export function manglePlugin(renames: Map<string, string> | undefined): EmitPlugin {
  let constants: readonly Recorded[] = [];
  const plugin: FinishingPlugin = {
    name: 'mangle',
    transformIR: (lowered) => {
      const r = mangleModule(lowered);
      constants = lowered.consts.flatMap(({ name }) => {
        const emitted = r.renames.get(name);
        const before = renames?.get(name);
        return emitted === undefined || before === emitted ? [] : [{ name, emitted, before }];
      });
      if (renames) for (const [from, to] of r.renames) renames.set(from, to);
      return r.module;
    },
    finished: (m) => {
      const standing = new Set(m.consts.map((c) => c.name));
      for (const { name, emitted, before } of constants) {
        if (standing.has(emitted)) continue;
        if (before === undefined) renames?.delete(name);
        else renames?.set(name, before);
      }
    },
  };
  return plugin;
}
