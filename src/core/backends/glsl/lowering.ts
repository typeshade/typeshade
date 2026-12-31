import { selectAsMix } from '../glsl-select.js';
import { maskOperatorsAsIntegers } from './mask-operators.js';
import { smoothstepEqualEdges } from '../smoothstep-helper.js';
import type { ModuleDecl } from '../../ir/index.js';
import { isPortableComputeEntry } from '../../passes/portable-kernel.js';
import { lowerWithEntries } from '../../emit.js';
import { applyIRPlugins, finishIRPlugins } from '../../emit/plugins.js';
import type { EntryOwner } from '../../passes/const-lift.js';
import { autoVars } from '../../passes/opt/index.js';
import { lowerSubgroupsToOneLane } from '../../passes/subgroups-one-lane.js';
import { sanitizeReservedIdents } from '../glsl-sanitize.js';
import { renamePredeclaredFunctions } from '../../passes/rename-predeclared.js';
import { spellModule } from '../../passes/spell-names.js';
import { sealHostSymbols } from '../../passes/host-lowering.js';
import { inheritSpellings, spellingsOf } from '../../spelling-plan.js';
import { renameMadeFunctions } from '../../emit/spelled-module.js';
import { hoistDiscardingCtorArgs } from '../glsl-legalize.js';
import { lowerSwitchContinues } from '../glsl-switch-continue.js';
import { lowerUniformBlockValues } from '../glsl-block-values.js';
import { lowerBareUniforms } from '../glsl-bare-uniforms.js';
import { lowerGlobalPlaceArguments } from '../glsl-global-places.js';
import { readLocalsInPlace } from '../../passes/local-places.js';
import { freeModuleObjectNames } from './module-object-names.js';
import { lowerHostLooseBlocks } from './host-loose-blocks.js';
import { lowerComputeToFragment } from './compute-lowering.js';
import { moveLocalPlaces } from './moved-locals.js';
import { lowerStorageToDataTexture } from './storage-emulation.js';
import { countLargeLoopsDown } from './count-down.js';
import { settleIntegers } from './settled-integers.js';
import { glslEs300Backend } from './backend.js';
import { settleConstantInitializers } from './constant-initializers.js';
import type { GlslEmitOptions } from './options.js';

export function glslEntryName(m: ModuleDecl, name: string | undefined): string | undefined {
  return name === undefined ? undefined : (spellingsOf(m).glsl.entries.get(name) ?? name);
}

export function glslBindingNames(m: ModuleDecl): ReadonlyMap<string, string> {
  return new Map([...spellingsOf(m).glsl.bindings].map(([written, emitted]) => [emitted, written]));
}

export function lowerForGlsl(
  authored: ModuleDecl,
  opts?: GlslEmitOptions,
  entries: EntryOwner = 'module',
): ModuleDecl {
  const plan = spellingsOf(authored);
  let m = lowerSubgroupsToOneLane(sealHostSymbols(authored, 'glsl'));
  m = freeModuleObjectNames(renamePredeclaredFunctions(m, 'glsl'), plan);
  const hasStorage = m.bindings.some((b) => b.space === 'storage');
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
          renameMadeFunctions(
            lowerWithEntries(src, glslEs300Backend, entries, undefined, opts?.fp64Flavor),
            plan.glsl,
            'glsl',
            'declarations',
          ),
          plan.glsl,
          'glsl',
        ),
        plan.glsl,
        plan.addedBindings,
      ),
    ),
    opts,
  );
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- preserve the deprecated option's existing loose-uniform contract.
  const blocks = opts?.emulateCompute ? plugged : lowerBareUniforms(plugged, plan.glsl);
  const legalized = hoistDiscardingCtorArgs(lowerUniformBlockValues(blocks));
  const written = moveLocalPlaces(
    lowerSwitchContinues(
      smoothstepEqualEdges(
        selectAsMix(maskOperatorsAsIntegers(settleConstantInitializers(legalized))),
      ),
    ),
  );
  const settled = countLargeLoopsDown(
    entries === 'module' ? settleIntegers(written, opts?.floatPrecision !== 'mediump') : written,
  );
  const finished = finishIRPlugins(settled, opts, {
    target: glslEs300Backend.id,
    fragment: entries !== 'module',
  });
  const spelled = inheritSpellings(finished, authored);
  return renameMadeFunctions(spelled, plan.glsl, 'glsl', 'declarations and callers');
}

export function withPortableLowering<T extends GlslEmitOptions>(
  m: ModuleDecl,
  opts?: T,
): T | undefined {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- normalizing INTO the deprecated flag is the point: one code path, not two.
  if (opts?.emulateCompute === true || !m.funcs.some(isPortableComputeEntry)) return opts;
  return { ...opts, emulateCompute: true } as T;
}
