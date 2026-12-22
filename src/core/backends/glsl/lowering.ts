import { selectAsMix } from '../glsl-select.js';
import { smoothstepEqualEdges } from '../smoothstep-helper.js';
import type { ModuleDecl } from '../../ir/index.js';
import { isPortableComputeEntry } from '../../passes/portable-kernel.js';
import { lowerForBackend, applyIRPlugins } from '../../emit.js';
import { autoVars } from '../../passes/opt/index.js';
import { lowerSubgroupsToOneLane } from '../../passes/subgroups-one-lane.js';
import { sanitizeReservedIdents } from '../glsl-sanitize.js';
import { renamePredeclaredFunctions } from '../../passes/rename-predeclared.js';
import { sanitizeVariableNames } from '../../passes/variable-names.js';
import { spellModule } from '../../passes/spell-names.js';
import { inheritSpellings, plannedNames, spellingsOf } from '../../spelling-plan.js';
import { hoistDiscardingCtorArgs } from '../glsl-legalize.js';
import { lowerSwitchContinues } from '../glsl-switch-continue.js';
import { lowerUniformBlockValues } from '../glsl-block-values.js';
import { lowerBareUniforms } from '../glsl-bare-uniforms.js';
import { lowerGlobalPlaceArguments } from '../glsl-global-places.js';
import { readLocalsInPlace } from '../../passes/local-places.js';
import { lowerHostLooseBlocks } from './host-loose-blocks.js';
import { lowerComputeToFragment } from './compute-lowering.js';
import { moveLocalPlaces } from './moved-locals.js';
import { lowerStorageToDataTexture } from './storage-emulation.js';
import { glslEs300Backend } from './backend.js';
import type { GlslEmitOptions } from './options.js';

export function glslEntryName(m: ModuleDecl, name: string | undefined): string | undefined {
  return name === undefined ? undefined : (spellingsOf(m).glsl.entries.get(name) ?? name);
}

export function glslBindingNames(m: ModuleDecl): ReadonlyMap<string, string> {
  return new Map([...spellingsOf(m).glsl.bindings].map(([written, emitted]) => [emitted, written]));
}

export function lowerForGlsl(authored: ModuleDecl, opts?: GlslEmitOptions): ModuleDecl {
  const plan = spellingsOf(authored);
  let m = lowerSubgroupsToOneLane(authored);
  m = renamePredeclaredFunctions(m, 'glsl');
  const storage = new Set(m.bindings.filter((b) => b.space === 'storage').map((b) => b.name));
  const hasStorage = storage.size > 0;
  if (hasStorage)
    m = sanitizeVariableNames(m, (name) => storage.has(name), plannedNames(plan.glsl));
  const hasComputeEntry = m.funcs.some(
    (f) => f.stage === 'compute' || f.attrs?.some((a) => a.startsWith('@compute')),
  );
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- this IS the deprecated flag's implementation; reading it here is what keeps it working as the undeclared-kernel synonym.
  const placed = (x: ModuleDecl): ModuleDecl => {
    const vars = autoVars(x);
    const out = lowerGlobalPlaceArguments(readLocalsInPlace(vars));
    return out === vars ? x : out;
  };
  const src = opts?.emulateCompute
    ? lowerStorageToDataTexture(
        lowerGlobalPlaceArguments(readLocalsInPlace(lowerComputeToFragment(autoVars(m)))),
      )
    : hasStorage && !hasComputeEntry
      ? lowerStorageToDataTexture(lowerGlobalPlaceArguments(readLocalsInPlace(autoVars(m))))
      : placed(m);
  const plugged = applyIRPlugins(
    lowerHostLooseBlocks(
      sanitizeReservedIdents(
        spellModule(
          lowerForBackend(src, glslEs300Backend, undefined, opts?.fp64Flavor),
          plan.glsl,
          'glsl',
        ),
        plan.glsl,
      ),
    ),
    opts,
  );
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- preserve the deprecated option's existing loose-uniform contract.
  const blocks = opts?.emulateCompute ? plugged : lowerBareUniforms(plugged, plan.glsl);
  const legalized = hoistDiscardingCtorArgs(lowerUniformBlockValues(blocks));
  return inheritSpellings(
    moveLocalPlaces(lowerSwitchContinues(smoothstepEqualEdges(selectAsMix(legalized)))),
    authored,
  );
}

export function withPortableLowering<T extends GlslEmitOptions>(
  m: ModuleDecl,
  opts?: T,
): T | undefined {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- normalizing INTO the deprecated flag is the point: one code path, not two.
  if (opts?.emulateCompute === true || !m.funcs.some(isPortableComputeEntry)) return opts;
  return { ...opts, emulateCompute: true } as T;
}
