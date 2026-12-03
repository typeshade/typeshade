import { checkRaised } from '../check-message.js';
import type { CheckTable, WithChecks } from '../check-sites.js';
import {
  DispatchBatch,
  type Checked,
  type ComputeEntry,
  type EntryBinding,
  type Workgroups,
} from '../host-entry.js';

export const ERROR_SLOT = '_err';

const WORDS = { k: 'a', n: null, st: 4, e: { k: 's', t: 'u32' } } as const;

const slotOf = (t: CheckTable): EntryBinding => ({
  name: ERROR_SLOT,
  group: t.group,
  binding: t.binding,
  space: 'storage',
  writes: true,
  rw: true,
  layout: WORDS,
  s: 'array<u32>',
});

const recordedEntries = new WeakMap<ComputeEntry, ComputeEntry>();

function recordedEntry(e: ComputeEntry, table: CheckTable): ComputeEntry {
  let made = recordedEntries.get(e);
  if (made === undefined) {
    made = { ...e, bindings: [...e.bindings, slotOf(table)] };
    recordedEntries.set(e, made);
  }
  return made;
}

interface Pending {
  readonly slot: Uint32Array;
  readonly table: CheckTable;
}

export class RecordedBatch extends DispatchBatch {
  #records: Pending[] = [];

  override async add(e: ComputeEntry, checked: Checked, wg: Workgroups): Promise<void> {
    const table = (e as WithChecks).errors;
    if (table === undefined) return super.add(e, checked, wg);
    const slot = new Uint32Array(1);
    this.#records.push({ slot, table });
    return super.add(
      recordedEntry(e, table),
      { ...checked, values: { ...checked.values, [ERROR_SLOT]: slot } },
      wg,
    );
  }

  override discard(): void {
    this.#records = [];
    super.discard();
  }

  override async flush(): Promise<void> {
    const records = this.#records;
    this.#records = [];
    await super.flush();
    let raised: Pending | undefined;
    for (const r of records) if (r.slot[0]! > (raised?.slot[0] ?? 0)) raised = r;
    if (raised === undefined) return;
    throw checkRaised(raised.slot[0]!, raised.table.sites);
  }
}
