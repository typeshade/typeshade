import { checkBindings, isBuffer, packed, type Checked } from '../../core/host-entry.js';
import { inferOwner, ownerOf, resourceOwner, type CallOwner } from '../../core/owner.js';
import { decide, layoutKind, residentState, type ResidentArrayState } from '../../core/resident.js';
import type { FragmentEntry } from '../../core/fragment-entry.js';

export interface Frame extends Checked {
  readonly owner: CallOwner;
  readonly bytes: Map<string, ArrayBuffer>;
  readonly residents: Map<string, ResidentArrayState>;
}

export function frameOf(e: FragmentEntry, v: unknown, site?: string): Frame {
  const residents = new Map<string, ResidentArrayState>();
  let view = v;
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
    const o: Record<string, unknown> = { ...(v as Record<string, unknown>) };
    for (const b of e.bindings) {
      const s = residentState(o[b.name]);
      if (s === undefined) continue;
      if (s.destroyed)
        throw new TypeError('This Buffer was disposed; make a new one with array().');
      if (!isBuffer(b) || b.space !== 'storage' || b.layout.k !== 'a' || b.layout.n !== null)
        throw new TypeError(
          `${e.name}(): binding "${b.name}" (${b.s}) takes no Buffer: only a storage array with no size does.`,
        );
      const refusal = s.outside?.(`${e.name}(): binding "${b.name}"`);
      if (refusal !== undefined) throw refusal;
      decide(s, layoutKind(b.layout), `${e.name}(): binding "${b.name}"`, site);
      residents.set(b.name, s);
      o[b.name] = s.view();
    }
    view = o;
  }
  const checked = checkBindings(e, view, new Set(residents.keys()));
  const owner = inferOwner(
    `${e.name}()`,
    e.bindings.map((b) => [
      `binding "${b.name}"`,
      residents.has(b.name)
        ? ownerOf(residents.get(b.name)!)
        : resourceOwner(checked.values[b.name]),
    ]),
  );
  const frame: Frame = { ...checked, bytes: new Map(), residents, owner };
  for (const b of e.bindings) {
    if (!isBuffer(b) || residents.has(b.name)) continue;
    frame.bytes.set(b.name, packed(b, checked.values[b.name]));
  }
  return frame;
}

export async function hostResidents(e: FragmentEntry, f: Frame): Promise<void> {
  for (const b of e.bindings) {
    const s = f.residents.get(b.name);
    if (s === undefined || !isBuffer(b)) continue;
    await s.sync();
    f.bytes.set(b.name, packed(b, s.host));
  }
}
