import { at } from '../../core/overrides.js';
import { describe } from '../../core/host-entry.js';
import type { PackEntry } from '../../core/manifest-types.js';
import type { TargetState } from '../program.js';

export function workgroupsOf(
  e: PackEntry,
  workgroups: number | readonly number[],
): readonly [number, number, number] {
  const wg = typeof workgroups === 'number' ? [workgroups] : workgroups;
  if (
    !Array.isArray(wg) ||
    wg.length < 1 ||
    wg.length > 3 ||
    !wg.every((n) => Number.isInteger(n) && n >= 0)
  )
    throw new TypeError(
      `"${e.name}"${at(e)}: workgroups is ${describe(workgroups)}; give n or [x, y?, z?], whole numbers.`,
    );
  return [wg[0]!, wg[1] ?? 1, wg[2] ?? 1];
}

export function targetsOf(
  fs: PackEntry,
  given: readonly TargetState[] | undefined,
): { readonly format: string; readonly blend?: object; readonly writeMask?: number }[] {
  const outputs = (fs.outputs ?? []).filter((o) => o.location !== undefined);
  const count = Math.max(0, ...outputs.map((o) => o.location! + 1));
  const out: { format: string; blend?: object; writeMask?: number }[] = [];
  for (let loc = 0; loc < count; loc++) {
    const t = given?.[loc] ?? 'rgba8unorm';
    const target = typeof t === 'string' ? { format: t } : t;
    const o = outputs.find((x) => x.location === loc);
    if (o !== undefined) {
      const wantsInt = /(^|<)(u32|i32)\b/.test(o.type);
      const isInt = /(uint|sint)$/.test(target.format);
      if (wantsInt !== isInt)
        throw new TypeError(
          `"${fs.name}"${at(fs)} writes ${o.type} at @location(${loc}), which a ${target.format} target cannot hold; use ${wantsInt ? 'an integer format such as rgba32uint' : 'a float or normalized format such as rgba8unorm'}.`,
        );
    }
    out.push(target);
  }
  return out;
}
