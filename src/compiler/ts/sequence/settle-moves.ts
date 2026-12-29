import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { externFnsOf } from '../../../core/ir/host-functions.js';
import { fnReads } from '../../../core/passes/effects.js';
import { isWorkgroupUniformCall } from '../../../core/passes/uniformity/workgroup-uniform-call.js';
import { stripOrigins } from '../function-values/identity/origin.js';
import { collectiveIn } from './collective.js';
import { stripMoved } from './moved.js';
import { nameChainBranches } from './receiver-choice.js';
import { opensLoopsIn } from './open-loops.js';
import type { MoveFacts } from './put-back.js';
import { holdsCallThat } from './reached.js';
import type { Fn } from './writes.js';

export function moveFactsOf(m: ModuleDecl): (fn: Fn) => () => MoveFacts {
  let found: Omit<MoveFacts, 'fn'> | undefined;
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const hosts = new Set(externFnsOf(m).map((h) => h.name));
  return (fn) => () => {
    found ??= {
      reads: fnReads(m),
      isCollective: collectiveIn(m),
      mayNotEnd: opensLoopsIn(m),
      runsHostCode: holdsCallThat(m, (call) => hosts.has(call.fn)),
      meetsWorkgroup: holdsCallThat(m, (call) => isWorkgroupUniformCall(call.fn)),
      structs: (name) => structs.get(name),
    };
    return { ...found, fn };
  };
}

export function settleMoves(m: ModuleDecl, built: Fn['built']): void {
  nameChainBranches(m.funcs, built);
  stripMoved(m.funcs);
  stripOrigins(m.funcs);
}
