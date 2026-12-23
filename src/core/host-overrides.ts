// Imported-entry specializations (0084). A variant is an entry object, so the existing
// per-device pipeline cache and the fp64-flavor cache keep their usual ownership.
import { describe, type ComputeEntry, type GeneratedCpu } from './host-entry.js';
import {
  constantsOf,
  wgslConstants,
  specializedWorkgroupShape,
  checkWorkgroupShape,
} from './overrides.js';
import { glslOverrideNames, pinOverrides } from './gl-overrides.js';
import {
  checkWorkgroupMemory,
  cpuOverrideValues,
  resizesWorkgroupMemory,
  specializedZeros,
  workgroupBytes,
} from './workgroup-memory.js';

const variants = /*#__PURE__*/ new WeakMap<ComputeEntry, Map<string, ComputeEntry>>();
const cpus = /*#__PURE__*/ new WeakMap<ComputeEntry, { cpu: GeneratedCpu; entry: ComputeEntry }>();

/** Validate and snapshot options when the host makes the call, before a scope records work. */
export function specializeEntry(e: ComputeEntry, options: unknown): ComputeEntry {
  if (options === undefined) return e;
  if (typeof options !== 'object' || options === null || Array.isArray(options))
    throw new TypeError(
      `${e.name}(): options takes { constants: { NAME: value } }; got ${describe(options)}.`,
    );
  const extra = Object.keys(options).find((n) => n !== 'constants');
  if (extra !== undefined)
    throw new TypeError(`${e.name}(): options has no "${extra}"; use "constants".`);
  const manifest = { overrides: e.overrides ?? [] };
  const constants = constantsOf(
    manifest,
    (options as { constants?: Readonly<Record<string, number | boolean>> }).constants,
  );
  if (constants === undefined) return e;
  let per = variants.get(e);
  if (per === undefined) variants.set(e, (per = new Map()));
  let v = per.get(constants.key);
  if (v === undefined) {
    const wg = specializedWorkgroupShape(
      { workgroupSize: e.wg, workgroupSizeOverrides: e.workgroupSizeOverrides },
      constants.values,
    );
    // Device maxima are checked when the owner is known. Invalid extents are refused now,
    // without allocating a workgroup array or accepting any work into the queue.
    checkWorkgroupShape(
      {
        maxComputeWorkgroupSizeX: 0xffffffff,
        maxComputeWorkgroupSizeY: 0xffffffff,
        maxComputeWorkgroupSizeZ: 0xffffffff,
        maxComputeInvocationsPerWorkgroup: Number.MAX_SAFE_INTEGER,
      },
      e,
      wg,
    );
    const changed = wg.some((n, i) => n !== e.wg[i]);
    const resized = resizesWorkgroupMemory({ ...e, overrideValues: constants.values });
    v = {
      ...e,
      wg,
      constants: wgslConstants(manifest, constants.values),
      overrideValues: constants.values,
      ...(changed || resized
        ? {
            gl: undefined,
            noGl: changed
              ? `a workgroup shape other than the declared default [${e.wg.join(', ')}] is not supported yet on the WebGL2 tier (Rule 11.8); selected workgroup shape [${wg.join(', ')}]`
              : 'workgroup-array lengths other than the declared default are not supported yet on the WebGL2 tier (Rule 11.8)',
          }
        : e.gl === undefined
          ? {}
          : {
              gl: {
                ...e.gl,
                vertex: pinOverrides(e.gl.vertex, constants.values, glslOverrideNames(manifest)),
              },
            }),
    };
    // An array override need not appear in @workgroup_size. Validate it independently.
    workgroupBytes(v);
    per.set(constants.key, v);
  }
  return v;
}

/** Apply an owner's actual limits before buffer uploads or pipeline creation. The CPU tier
 *  uses WebGPU's portable minima, which also bounds allocation of specialized zero arrays. */
export function checkEntryLimits(
  e: ComputeEntry,
  limits: Readonly<Record<string, number>> = {},
): void {
  checkWorkgroupShape(limits, e, e.wg);
  checkWorkgroupMemory(e, limits);
}

/** Select pre-generated CPU closures and resize reachable workgroup zeros only on the CPU
 *  tier, after its allocation limit was checked. The authored defaults keep their own module. */
export function cpuSpecialization(
  cpu: GeneratedCpu,
  e: ComputeEntry,
): { cpu: GeneratedCpu; entry: ComputeEntry } {
  if (e.overrideValues === undefined) return { cpu, entry: e };
  let v = cpus.get(e);
  if (v === undefined) {
    if (cpu.specialize === undefined)
      throw new TypeError(
        `${e.name}(): this host module has no generated CPU override factory; rebuild it with this compiler.`,
      );
    v = {
      cpu: cpu.specialize(cpuOverrideValues(e.overrides, e.overrideValues)),
      entry: { ...e, workgroupZero: specializedZeros(e) },
    };
    cpus.set(e, v);
  }
  return v;
}
