import type { ClassFunction } from '../class-methods/model.js';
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
