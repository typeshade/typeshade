import type { FaceExport, HostExport } from '../host-face-contracts.js';
import { withoutViewMarks } from '../host-view/library-names.js';

export function reported(e: FaceExport): HostExport {
  if (e.kind === 'class' || e.kind === 'alias')
    return { kind: 'struct', name: e.name, type: e.type };
  if (e.kind === 'shape') return { kind: 'never', name: e.name, reason: e.reason, typeOnly: true };
  if (e.kind === 'compute' || e.kind === 'fragment')
    return {
      ...e,
      bindingsType: withoutViewMarks(e.bindingsType),
      ...('queuedType' in e && e.queuedType !== undefined
        ? { queuedType: withoutViewMarks(e.queuedType) }
        : {}),
      ...('waitingType' in e && e.waitingType !== undefined
        ? { waitingType: withoutViewMarks(e.waitingType) }
        : {}),
    };
  return e;
}
