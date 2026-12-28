import { gap, na, type Row, typed } from '../model.js';

export const FLOAT_BITS_AND_PACKING_ROWS: readonly Row[] = [
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`isnan`',
    covers: ['glsl:builtinFunctions:8.3:isnan'],
    evidence:
      'src/compiler/ts/codes.ts#TS_CODES.UNKNOWN_FN (TS8004); src/compiler/ts/lower/expression-call/unknown-function.ts#refuseUnknownFunction~"unknownFunctionSentence(callee)" (the unknown-function refusal)',
    webgpu: na('WGSL has no such built-in (no NaN test)'),
    webgl2: gap(
      11,
      'refused by name today as TS8004 (measured with compile(), 2026-10-12); no WGSL spelling; WebGL2-only, so its door is a §9.3 row or a §10 capability (Rule 11.16); door: none yet. Rule 11.2 measures a target divergence before it is kept',
      642,
    ),
    webgl2Only: { door: 'none' },
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`isinf`',
    covers: ['glsl:builtinFunctions:8.3:isinf'],
    evidence:
      'src/compiler/ts/codes.ts#TS_CODES.UNKNOWN_FN (TS8004); src/compiler/ts/lower/expression-call/unknown-function.ts#refuseUnknownFunction~"unknownFunctionSentence(callee)" (the unknown-function refusal)',
    webgpu: na('WGSL has no such built-in (no infinity test)'),
    webgl2: gap(
      11,
      'refused by name today as TS8004 (measured with compile(), 2026-10-12); no WGSL spelling; WebGL2-only, so its door is a §9.3 row or a §10 capability (Rule 11.16); door: none yet. Rule 11.2 measures a target divergence before it is kept',
      642,
    ),
    webgl2Only: { door: 'none' },
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`floatBitsToInt`',
    covers: ['glsl:builtinFunctions:8.3:floatBitsToInt'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.floatBitsToInt; src/compiler/ts/lower/expression-call.ts#BITCAST_ID|lowerBitBuiltinCall~"the signed forms are not here yet" (the bitcast targets and the TS8003 site); docs/roadmap.md:185 (roadmap 0.2 item 8a)',
    note: 'bitcast<i32>',
    webgpu: gap(
      9,
      'WGSL bitcast<i32> exists; refused today as TS8003 (measured with compile(), 2026-10-12): the signed forms are not here yet; roadmap 0.2 item 8a lists bitcast in a shipped row (docs/roadmap.md:185)',
      640,
    ),
    webgl2: gap(
      9,
      'WGSL bitcast<i32> exists; refused today as TS8003 (measured with compile(), 2026-10-12): the signed forms are not here yet; roadmap 0.2 item 8a lists bitcast in a shipped row (docs/roadmap.md:185)',
      640,
    ),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`floatBitsToUint`',
    covers: ['glsl:builtinFunctions:8.3:floatBitsToUint'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.floatBitsToUint; src/compiler/ts/lower/expression-call.ts#BITCAST_ID',
    note: 'bitcast<u32>',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('src/compiler/ts/builtin-breadth.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`intBitsToFloat`',
    covers: ['glsl:builtinFunctions:8.3:intBitsToFloat'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.intBitsToFloat; src/compiler/ts/lower/expression-call.ts#BITCAST_ID|lowerBitBuiltinCall~"authorTypeText(target.from)" (the bitcast targets and the TS8003 site); docs/roadmap.md:185 (roadmap 0.2 item 8a)',
    note: 'bitcast<f32>',
    webgpu: gap(
      9,
      'WGSL bitcast<f32> of an i32 exists; refused today as TS8003 (measured with compile(), 2026-10-12): the signed forms are not here yet; roadmap 0.2 item 8a lists bitcast in a shipped row (docs/roadmap.md:185)',
      640,
    ),
    webgl2: gap(
      9,
      'WGSL bitcast<f32> of an i32 exists; refused today as TS8003 (measured with compile(), 2026-10-12): the signed forms are not here yet; roadmap 0.2 item 8a lists bitcast in a shipped row (docs/roadmap.md:185)',
      640,
    ),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`uintBitsToFloat`',
    covers: ['glsl:builtinFunctions:8.3:uintBitsToFloat'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.uintBitsToFloat; src/compiler/ts/lower/expression-call.ts#BITCAST_ID',
    note: 'bitcast<f32>',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('src/compiler/ts/builtin-breadth.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`packSnorm2x16`',
    covers: ['glsl:builtinFunctions:8.4:packSnorm2x16'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.packSnorm2x16; src/compiler/ts/math-alias.ts#BIT_BUILTIN_NAMES',
    note: 'pack2x16snorm',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('src/compiler/ts/builtin-breadth.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`unpackSnorm2x16`',
    covers: ['glsl:builtinFunctions:8.4:unpackSnorm2x16'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.unpackSnorm2x16; src/compiler/ts/math-alias.ts#BIT_BUILTIN_NAMES',
    note: 'unpack2x16snorm',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('examples/shade-examples.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`packUnorm2x16`',
    covers: ['glsl:builtinFunctions:8.4:packUnorm2x16'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.packUnorm2x16; src/compiler/ts/math-alias.ts#BIT_BUILTIN_NAMES',
    note: 'pack2x16unorm',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('src/compiler/ts/builtin-breadth.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`unpackUnorm2x16`',
    covers: ['glsl:builtinFunctions:8.4:unpackUnorm2x16'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.unpackUnorm2x16; src/compiler/ts/math-alias.ts#BIT_BUILTIN_NAMES',
    note: 'unpack2x16unorm',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('examples/shade-examples.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`packHalf2x16`',
    covers: ['glsl:builtinFunctions:8.4:packHalf2x16'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.packHalf2x16; src/compiler/ts/math-alias.ts#BIT_BUILTIN_NAMES',
    note: 'pack2x16float',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('src/compiler/ts/builtin-breadth.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL built-in function',
    name: '`unpackHalf2x16`',
    covers: ['glsl:builtinFunctions:8.4:unpackHalf2x16'],
    evidence:
      'src/compiler/ts/foreign-names.ts#FOREIGN_NAMES.unpackHalf2x16; src/compiler/ts/math-alias.ts#BIT_BUILTIN_NAMES',
    note: 'unpack2x16float',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('examples/shade-examples.test.ts'),
  },
];
