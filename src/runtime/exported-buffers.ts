import type { CallOwner } from '../core/owner.js';

interface ExportedBuffer {
  forget(owner: CallOwner): Promise<void>;
}

export const exportedBuffers = new Set<ExportedBuffer>();

export async function forgetOwner(owner: CallOwner): Promise<void> {
  for (const b of exportedBuffers) await b.forget(owner);
}
