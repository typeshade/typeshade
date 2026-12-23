import { BIT_HELPER_OF, bitHelperDefs } from '../backends/glsl-bits.js';
import { intHelperDefs } from '../backends/glsl-int.js';
import { GLSL_INT_HELPERS } from '../glsl-writer-names.js';
import { INTRINSIC_HELPERS } from '../intrinsics.js';
import { ldexpHelperDefs } from '../intrinsics/bit-formats.js';
import type { ShaderType } from '../ir/index.js';

const INTEGER_TYPES = (['i32', 'u32'] as const).flatMap((elem): readonly ShaderType[] => [
  { kind: 'scalar', scalar: elem },
  ...([2, 3, 4] as const).map((n): ShaderType => ({ kind: 'vec', n, elem })),
]);

const FLOAT_TYPES: readonly ShaderType[] = [
  { kind: 'scalar', scalar: 'f32' },
  ...([2, 3, 4] as const).map((n): ShaderType => ({ kind: 'vec', n, elem: 'f32' })),
];

const everyUse = <T>(names: readonly string[], use: (name: string, type: ShaderType) => T): T[] =>
  names.flatMap((name) => INTEGER_TYPES.map((type) => use(name, type)));

const DEFINITIONS: readonly string[] = [
  ...new Set([
    ...Object.entries(INTRINSIC_HELPERS)
      .filter(([id]) => id !== 'ldexp')
      .map(([, h]) => h.def),
    ...ldexpHelperDefs(FLOAT_TYPES),
    ...bitHelperDefs(everyUse(Object.keys(BIT_HELPER_OF), (fn, argType) => ({ fn, argType }))),
    ...intHelperDefs(everyUse(GLSL_INT_HELPERS, (helper, type) => ({ helper, type }))),
  ]),
];

export const glslHelpersIn = (program: string): readonly string[] =>
  DEFINITIONS.filter((text) => program.includes(`\n${text}\n`));
