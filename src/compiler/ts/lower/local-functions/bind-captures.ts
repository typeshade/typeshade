import type { LoweringScope } from '../../context.js';
import type { CaptureBinding } from './captures.js';

export function bindCaptures(captures: readonly CaptureBinding[], scope: LoweringScope): void {
  for (const c of captures) {
    const named = c.byName && !scope.hasInCurrent(c.binding.name);
    const ir = c.binding.irName ?? c.binding.name;
    const stored = scope.define(named ? c.binding : { ...c.binding, name: `#${ir}`, irName: ir });
    scope.bindDeclaration(c.key, stored);
  }
}
