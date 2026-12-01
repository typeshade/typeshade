import { type Row, typed } from '../model.js';

export const FUNCTIONS_ABS_TO_ATANH_ROWS: readonly Row[] = [
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`abs`',
    covers: ['wgsl:builtinFunctions:abs'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'abs\'"; src/core/builtins/overlay.ts#MATH~"\'abs\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/compiler/ts/builtin-breadth.test.ts'),
    webgl2: typed('src/compiler/ts/builtin-breadth.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`acos`',
    covers: ['wgsl:builtinFunctions:acos'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'acos\'"; src/core/builtins/overlay.ts#MATH~"\'acos\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`acosh`',
    covers: ['wgsl:builtinFunctions:acosh'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'acosh\'"; src/core/builtins/overlay.ts#MATH~"\'acosh\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`all`',
    covers: ['wgsl:builtinFunctions:all'],
    evidence:
      'src/core/intrinsics.ts#INTRINSIC_HELPERS; src/core/builtins/overlay.ts#MATH~"\'all\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`any`',
    covers: ['wgsl:builtinFunctions:any'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'any\'"; src/core/builtins/overlay.ts#MATH~"\'any\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`array`',
    covers: ['wgsl:builtinFunctions:array'],
    evidence: 'docs/language-design.md:1515-1525',
    note: 'constructor or conversion; no INTRINSICS row',
    webgpu: typed('src/compiler/ts/array-literal.test.ts'),
    webgl2: typed('src/compiler/ts/array-literal.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`arrayLength`',
    covers: ['wgsl:builtinFunctions:arrayLength'],
    evidence:
      'src/core/intrinsics.ts#INTRINSICS.arrayLength; src/core/builtins/overlay.ts#ATOMICS_BARRIERS',
    note: 'INTRINSICS row with a GLSL spelling; on WebGL2 inside a compute entry through the pass program (Rule 10.5 lifted for #137-#139); also: in a draw it fails closed (Rule 10.3)',
    webgpu: typed('src/compiler/ts/array-length.test.ts'),
    webgl2: typed('scripts/gpu-differential.ts', 'compute entry only, change 0054'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`asin`',
    covers: ['wgsl:builtinFunctions:asin'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'asin\'"; src/core/builtins/overlay.ts#MATH~"\'asin\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`asinh`',
    covers: ['wgsl:builtinFunctions:asinh'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'asinh\'"; src/core/builtins/overlay.ts#MATH~"\'asinh\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atan`',
    covers: ['wgsl:builtinFunctions:atan'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'atan\'"; src/core/builtins/overlay.ts#MATH~"\'atan\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atan2`',
    covers: ['wgsl:builtinFunctions:atan2'],
    evidence:
      'src/core/intrinsics.ts#INTRINSICS.atan2; src/core/builtins/overlay.ts#MATH~"\'atan2\'"',
    note: 'INTRINSICS row with a GLSL spelling',
    webgpu: typed('src/compiler/ts/builtins.test.ts'),
    webgl2: typed('src/compiler/ts/builtins.test.ts'),
  },
  {
    table: 'B',
    kind: 'WGSL built-in function',
    name: '`atanh`',
    covers: ['wgsl:builtinFunctions:atanh'],
    evidence:
      'src/core/intrinsics.ts#PORTABLE_INTRINSICS~"\'atanh\'"; src/core/builtins/overlay.ts#MATH~"\'atanh\'"',
    note: 'the same spelling in WGSL and GLSL ES 3.00; no INTRINSICS entry',
    webgpu: typed('src/core/intrinsic-coverage.test.ts'),
    webgl2: typed('src/core/intrinsic-coverage.test.ts'),
  },
];
