import type { FaceExport, HostExport } from '../host-face-contracts.js';

export function reported(e: FaceExport): HostExport {
  if (e.kind === 'class') return { kind: 'struct', name: e.name, type: e.type };
  if (e.kind === 'shape') return { kind: 'never', name: e.name, reason: e.reason, typeOnly: true };
  return e;
}
