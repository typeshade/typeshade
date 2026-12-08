// Implements: Rule 6.6
import { at } from '../../core/overrides.js';
import { describe } from '../../core/host-entry.js';
import type { PackEntry, PackIo } from '../../core/manifest-types.js';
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

const varyingsOf = (ios: readonly PackIo[] | undefined): PackIo[] =>
  (ios ?? []).filter((io) => io.builtin === undefined && io.location !== undefined);

// Why: GLSL ES 3.00 links a varying by name and WGSL by location, and `compile()` cannot read the pair that a host draws from several entries.
export function checkDrawnPair(vs: PackEntry, fs: PackEntry | undefined, prefix: string): void {
  if (fs === undefined) return;
  for (const want of varyingsOf(fs.inputs)) {
    const slot = `@location(${want.location})`;
    const have = vs.outputs?.find((o) => o.builtin === undefined && o.location === want.location);
    if (have?.name === want.name) continue;
    throw new TypeError(
      `${prefix}: ${
        have === undefined
          ? `"${fs.name}" reads ${slot}, which "${vs.name}" does not produce. Give it an output there`
          : `${slot} leaves "${vs.name}" as "${have.name}" and enters "${fs.name}" as "${want.name}"; GLSL ES 3.00 links a varying by name, so the two sides of a slot carry one name. Rename one of them`
      }, or draw another pair.`,
    );
  }
}
