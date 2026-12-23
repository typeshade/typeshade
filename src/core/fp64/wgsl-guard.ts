export interface GuardSlot {
  readonly group: number;
  readonly binding: number;
}

export function guardSlotOf(wgsl: string): GuardSlot | undefined {
  const m = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var\s+_fp64\b/.exec(wgsl);
  return m === null ? undefined : { group: Number(m[1]), binding: Number(m[2]) };
}
