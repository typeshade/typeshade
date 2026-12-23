import { gap, na, type Row, typed } from '../model.js';

export const STATEMENTS_AND_PREPROCESSOR_ROWS: readonly Row[] = [
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`if`, `if`/`else`',
    covers: ['glsl:statements:6.2:if', 'glsl:statements:6.2:if-else'],
    evidence:
      'src/compiler/ts/lower/statement.ts#lowerIf; src/core/emit.ts#emitStmt~"arms.forEach"',
    note: 'an else if chain lowers into one if node with several arms (src/compiler/ts/lower/statement.ts:2085-2090)',
    webgpu: typed('examples/shade-examples.test.ts'),
    webgl2: typed('src/core/backends/glsl-legalize.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`switch`/`case` with fall-through',
    covers: ['glsl:statements:6.2:switch', 'glsl:statements:6.2:case'],
    evidence:
      'docs/language-design.md:553-557; src/compiler/ts/lower/control/switch.ts#lowerSwitch; src/core/emit.ts#emitStmt~"switchHead"',
    webgpu: typed(
      'src/compiler/ts/ts-syntax.test.ts',
      'also: fall-through between case bodies is refused (Rule 7.3, TS8017)',
    ),
    webgl2: typed(
      'src/core/backends/glsl.test.ts',
      'also: fall-through between case bodies is refused (Rule 7.3, TS8017)',
    ),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`default`',
    covers: ['glsl:statements:6.2:default'],
    evidence:
      'src/compiler/ts/lower/control/switch.ts#lowerSwitch~"no body"; src/core/emit.ts#emitStmt~"default: {"',
    note: 'also: a case selector written above default with no body is refused (TS8017, src/compiler/ts/lower/control.ts:754-770)',
    webgpu: typed('src/compiler/ts/operators-statements.test.ts'),
    webgl2: typed('examples/shade-examples.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`for`, `while`',
    covers: ['glsl:statements:6.3:for', 'glsl:statements:6.3:while'],
    evidence:
      'src/compiler/ts/lower/control.ts#lowerFor|lowerWhile; src/core/emit.ts#emitStmt~"forHeader"',
    note: 'a while loop lowers into the one top-tested for node (src/compiler/ts/lower/control.ts:458)',
    webgpu: typed('src/compiler/ts/block-scope.test.ts'),
    webgl2: typed('src/compiler/ts/runtime-loop-bound.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`do…while`',
    covers: ['glsl:statements:6.3:do'],
    evidence:
      'src/compiler/ts/lower/statement.ts#lowerStatementKind~"isDoStatement"; src/compiler/ts/codes.ts#TS_CODES.UNSUPPORTED (TS8099); docs/roadmap.md:209 (roadmap T13)',
    webgpu: gap(
      12,
      'refused today with no rule number: refused as TS8099; GLSL ES 3.00 has do…while and WGSL does not, so the refusal names the portable while (measured with compile(), 2026-10-12); roadmap T13 names it (docs/roadmap.md:209)',
      160,
    ),
    webgl2: gap(
      12,
      'refused today with no rule number: the same TS8099 refusal stops compile() before the GLSL writer runs; roadmap T13 names it (docs/roadmap.md:209)',
      160,
    ),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`continue`',
    covers: ['glsl:statements:6.4:continue'],
    evidence:
      'src/compiler/ts/lower/statement.ts#lowerStatementKind~"isContinueStatement"; src/core/emit.ts#emitStmt~"continue;"',
    webgpu: typed('examples/shade-examples.test.ts'),
    webgl2: typed('examples/shade-examples.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`break`',
    covers: ['glsl:statements:6.4:break'],
    evidence:
      'src/compiler/ts/lower/statement.ts#lowerStatementKind~"isBreakStatement"; src/core/emit.ts#emitStmt~"break;"',
    note: 'a trailing break of a case is dropped by lowerSwitch (src/compiler/ts/lower/statement.ts:223)',
    webgpu: typed('src/core/ir/loop-count.test.ts'),
    webgl2: typed('examples/shade-examples.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`return`',
    covers: ['glsl:statements:6.4:return'],
    evidence:
      'src/compiler/ts/lower/statement.ts#lowerStatementKind~"isReturnStatement"; src/core/emit.ts#emitStmt~"return;"',
    webgpu: typed('src/compiler/ts/operators-statements.test.ts'),
    webgl2: typed('src/compiler/ts/convert-ctor.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL statement',
    name: '`discard`',
    covers: ['glsl:statements:6.4:discard'],
    evidence: 'docs/language-design.md:579-585; src/core/emit.ts#emitStmt~"discard;"',
    note: 'Rule 7.7',
    webgpu: typed('src/compiler/ts/builtins.test.ts'),
    webgl2: typed('src/compiler/ts/builtins.test.ts'),
  },
  {
    table: 'C',
    kind: 'GLSL preprocessor',
    name: '`#version`, `#extension`, `#pragma`, `#define`',
    covers: [
      'glsl:preprocessor:3.4:#version',
      'glsl:preprocessor:3.5:#extension',
      'glsl:preprocessor:3.5:#pragma',
      'glsl:preprocessor:3.5:#define',
    ],
    evidence:
      'src/core/backends/glsl/assembly.ts#assembleGlslParts~"#version 300 es" (#version 300 es); src/core/backends/glsl/backend.ts#glslEs300Backend.modulePreamble~"#extension ${d} : require" (#extension); src/core/backends/glsl/assembly.ts#assembleGlslParts~"#define ${o.name}" (#define)',
    webgpu: na('WGSL has no preprocessor'),
    webgl2: na(
      'the writer emits #version, #extension and #define (src/core/backends/glsl/assembly.ts#assembleGlslParts~"#version 300 es"|assembleGlslParts~"#define ${o.name}") and no #pragma; the author of a "use typeshade" program writes no directive, and an override or a constant is the portable form',
    ),
  },
  {
    table: 'C',
    kind: 'GLSL preprocessor',
    name: '`#if`, `#elif`, `#endif`',
    covers: [
      'glsl:preprocessor:3.5:#if',
      'glsl:preprocessor:3.5:#elif',
      'glsl:preprocessor:3.5:#endif',
    ],
    evidence:
      'src/core/variant-family.ts#variantFamily~"[...preamble, \'\', ...ladder"; src/core/variant-family.ts#variantFamily~"source: [...ladder" (#endif of the ladder); src/core/variant-family.ts#buildGuarded~"i === 0 ?" (the #if and #elif heads); src/core/backends/glsl/assembly.ts#assembleGlslParts~"#ifndef ${o.name}" (the #endif after an #ifndef default)',
    note: 'also: typed through the host export variantFamily().emitGuarded, which writes this ladder for a host that owns the define (`guardCondition` of `src/core/variant-family.ts`); test src/core/variant-family.test.ts:123-125 reads the ladder',
    webgpu: na('WGSL has no preprocessor'),
    webgl2: na(
      'the author of a "use typeshade" program writes no directive; the ladder comes only from a host export, variantFamily().emitGuarded',
    ),
  },
  {
    table: 'C',
    kind: 'GLSL preprocessor',
    name: '`#ifndef`',
    covers: ['glsl:preprocessor:3.5:#ifndef'],
    evidence:
      'src/core/backends/glsl/assembly.ts#assembleGlslParts~"#ifndef ${o.name}" (#ifndef around an override default)',
    webgpu: na('WGSL has no preprocessor'),
    webgl2: na(
      'the writer emits #ifndef around an override default (src/core/backends/glsl/assembly.ts#assembleGlslParts~"#ifndef ${o.name}"); the author writes no directive, and an override is the portable form',
    ),
  },
  {
    table: 'C',
    kind: 'GLSL preprocessor',
    name: '`#ifdef`, `#else`',
    covers: ['glsl:preprocessor:3.5:#ifdef', 'glsl:preprocessor:3.5:#else'],
    evidence:
      'src/core/backends/glsl/assembly.ts#assembleGlslParts~"#version 300 es"|assembleGlslParts~"#define ${o.name}" (the directives the writer emits); src/core/variant-family.ts#buildGuarded~"i === 0 ?" (the ladder uses #if and #elif)',
    webgpu: na('WGSL has no preprocessor'),
    webgl2: na(
      'emitted nowhere in non-test source; the author of a "use typeshade" program writes no directive',
    ),
  },
  {
    table: 'C',
    kind: 'GLSL preprocessor',
    name: '`#`, `#undef`, `#error`, `#line`',
    covers: [
      'glsl:preprocessor:3.5:#',
      'glsl:preprocessor:3.5:#undef',
      'glsl:preprocessor:3.5:#error',
      'glsl:preprocessor:3.5:#line',
    ],
    evidence:
      'src/core/backends/glsl/assembly.ts#assembleGlslParts~"#version 300 es"|assembleGlslParts~"#define ${o.name}" (the directives the writer emits); src/core/backends/glsl/override-constants.ts#overrideLines~"#undef ${o.name}" (#undef after an override is read)',
    webgpu: na('WGSL has no preprocessor'),
    webgl2: na(
      'the writer emits #undef after an override is read, and none of the others; TypeScript source has no directive',
    ),
  },
  {
    table: 'C',
    kind: 'GLSL preprocessor',
    name: '`defined`',
    covers: ['glsl:preprocessor:3.5:defined'],
    evidence:
      'src/core/variant-family.ts#guardCondition (guardCondition writes the defined test and its negation); src/core/variant-family.ts#buildGuarded~"guardCondition(v.axes" (the ladder head that carries it)',
    note: 'also: typed through the host export variantFamily().emitGuarded (`guardCondition` of `src/core/variant-family.ts`); test src/core/variant-family.test.ts reads the operator through selectGuardedArm',
    webgpu: na('WGSL has no preprocessor'),
    webgl2: na(
      'the author of a "use typeshade" program writes no directive, so the operator has no author spelling; the writer emits no #if expression (src/core/backends/glsl/assembly.ts#assembleGlslParts~"#version 300 es"|assembleGlslParts~"#define ${o.name}"), and the host export variantFamily().emitGuarded writes defined(X)',
    ),
  },
  {
    table: 'C',
    kind: 'GLSL preprocessor',
    name: '`__LINE__`, `__FILE__`, `__VERSION__`, `GL_ES`',
    covers: [
      'glsl:preprocessor:3.5:__LINE__',
      'glsl:preprocessor:3.5:__FILE__',
      'glsl:preprocessor:3.5:__VERSION__',
      'glsl:preprocessor:3.5:GL_ES',
    ],
    evidence:
      'src/core/backends/glsl/assembly.ts#assembleGlslParts~"#version 300 es"|assembleGlslParts~"#define ${o.name}" (the writer names none of them)',
    webgpu: na('WGSL has no preprocessor macro'),
    webgl2: na(
      'predefined macros of the ES preprocessor; TypeScript has no macro and the writer names none of them',
    ),
  },
];
