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

const checked = new WeakMap<PackEntry, WeakSet<PackEntry>>();

const varyingsOf = (ios: readonly PackIo[] | undefined): readonly PackIo[] =>
  (ios ?? []).filter((io) => io.builtin === undefined && io.location !== undefined);

// Why: GLSL ES 3.00 links a varying by name and WGSL by location, and `compile()` cannot read the pair that a host draws from several entries.
export function checkDrawnPair(vs: PackEntry, fs: PackEntry | undefined): void {
  if (fs === undefined || checked.get(vs)?.has(fs) === true) return;
  const outputAt = new Map(varyingsOf(vs.outputs).map((o) => [o.location, o] as const));
  const prefix = `The render pipeline of "${fs.name}"${at(fs)}`;
  for (const want of varyingsOf(fs.inputs)) {
    const slot = `@location(${String(want.location)})`;
    const have = outputAt.get(want.location);
    if (have === undefined)
      throw new TypeError(
        `${prefix}: "${fs.name}" reads ${slot} as "${want.name}", which "${vs.name}" does not produce. ` +
          `Add an output at ${slot} to "${vs.name}", or draw a vertex entry that has one.`,
      );
    if (have.type !== want.type)
      throw new TypeError(
        `${prefix}: ${slot} leaves "${vs.name}" as ${have.type} ("${have.name}") and enters "${fs.name}" as ${want.type} ("${want.name}"); ` +
          `an interstage slot is one type on both sides. Give the two sides one type, or draw another pair.`,
      );
    if (have.name !== want.name)
      throw new TypeError(
        `${prefix}: ${slot} leaves "${vs.name}" as "${have.name}" and enters "${fs.name}" as "${want.name}"; ` +
          `GLSL ES 3.00 links a varying by name, so the two sides of a slot carry one name. ` +
          `Give the slot one name in both entries, or draw another pair.`,
      );
  }
  const of = checked.get(vs) ?? new WeakSet<PackEntry>();
  of.add(fs);
  checked.set(vs, of);
}
