import { BUILTINS } from './builtin-tables.js';
import { GPU_STUBS } from './gpu-stubs.js';

/** The names of every builtin function the CPU backends ({@link compileModule},
 *  {@link compileModuleJs}) evaluate with real arithmetic, as a read-only set. Meant for
 *  tests: the union of this set and {@link ORACLE_GPU_STUB_NAMES} should cover every
 *  intrinsic in {@link INTRINSICS} and {@link PORTABLE_INTRINSICS}, so a test can assert
 *  that each intrinsic a shader can emit for WGSL or GLSL also has a CPU implementation
 *  or a documented placeholder.
 *
 *  Exported from `typeshade`.
 */
export const ORACLE_BUILTIN_NAMES: ReadonlySet<string> = new Set(Object.keys(BUILTINS));

/** The names of every GPU-only intrinsic the CPU backends cannot genuinely evaluate, as a
 *  read-only set: `textureSample`, `textureSampleLevel`, `textureSampleBias`,
 *  `textureSampleGrad`, `textureLoad`, their 2d-array forms (`textureSampleArray`,
 *  `textureSampleLevelArray`, `textureSampleBiasArray`, `textureSampleGradArray`,
 *  `textureLoadArray`), the depth comparisons, `textureDimensions` (and its 3d twin),
 *  `textureNumLayers`, and the derivatives `fwidth`, `dpdx` and
 *  `dpdy`. A texture read needs the GPU's sampler and texture memory, and a derivative
 *  needs neighbouring fragments; a CPU run of a single invocation has neither. Calling
 *  one of these from a module compiled with {@link compileModule} or
 *  {@link compileModuleJs} throws, unless the module was compiled with
 *  `{ gpuStubs: true }`; then it returns a placeholder: `[0, 0, 0, 1]` for a texture
 *  read, `[1, 1]` for `textureDimensions`, `1` for `textureNumLayers` and `0` for a
 *  derivative. Meant for tests: the union of this set and {@link ORACLE_BUILTIN_NAMES}
 *  should cover every intrinsic in {@link INTRINSICS} and {@link PORTABLE_INTRINSICS},
 *  so a test can assert that each intrinsic a shader can emit has either a CPU
 *  implementation or a documented placeholder.
 *
 *  Exported from `typeshade`.
 */
export const ORACLE_GPU_STUB_NAMES: ReadonlySet<string> = new Set(Object.keys(GPU_STUBS));
