// ═══ Shader DSL — production-emit plugins (`typeshade/emit-prod`) ═══
//
// Ship-time transforms for the emitted shader text, composed the Vite/Webpack
// way: each transform is a named EmitPlugin, and you pass a `{ plugins: [...] }`
// bag to the emit call. Deliberately on its OWN subpath — the core emit path
// carries only the neutral plugin seam, so a runtime-emit consumer that never
// imports this module bundles ZERO bytes of it. This is where the
// production-emit axis grows (a forced-inline plugin is the planned next
// resident); the main barrel stays runtime-only, the same split
// `typeshade/dev` made for the lint/measure tooling (X-GIS #740 R2b).
//
// Typical build-time use:
//
//   import { obfuscate, decodeShaderLog } from 'typeshade/emit-prod'
//   const renames = new Map<string, string>()
//   const fs = emitGlslModule(m, 'fragment', {
//     parens: 'minimal',
//     plugins: obfuscate({ renames }),
//   })
//   // …keep `renames` out of the bundle; it is what turns a shipped driver
//   // error back into authored names:
//   console.error(decodeShaderLog(info.messages[0].message, renames))
//
// Every renderable example is compiled AND pixel-compared through obfuscate()
// on real Tint + ANGLE by playground/e2e/_emit-obfuscate-gate.spec.ts.

import type { EmitPlugin } from './core/emit.js';
import type { ModuleDecl } from './core/ir/index.js';
import { manglePlugin } from './core/emit-mangle-plugin.js';
import { dropUnreadConstants, dropUnreadStructs } from './core/passes/drop-unread-constants.js';
import type { MinifyOptions } from './core/emit-minify.js';
import { minifyPlugin } from './core/emit-minify-plugin.js';
import { aliasSparing } from './core/emit-alias.js';
import { hostNameOf } from './core/host-spelling.js';
import { pruneRedundantPrototypes } from './core/emit-prune.js';
import {
  forceInline as inlineModule,
  type InlineOpaque,
  type InlineDecision,
} from './core/passes/force-inline.js';
import type { DeclaringPlugin } from './core/emit/plugins.js';
import { settleConstExprs } from './core/passes/const-expr.js';
import { autoVars, constFold } from './core/passes/opt/index.js';
import { foldInlinedStructs } from './core/passes/opt/fold-inlined-structs.js';
import { smoothstepEqualEdges } from './core/backends/smoothstep-helper.js';

export type { EmitPlugin, EmitOptions } from './core/emit.js';
export { minifyShaderText, type MinifyOptions } from './core/emit-minify.js';
export { aliasShaderTypes } from './core/emit-alias.js';
export { pruneRedundantPrototypes } from './core/emit-prune.js';
export { decodeShaderLog, invertRenames, type DecodedName } from './core/decode-log.js';
export { mangleModule, type MangleResult } from './core/passes/mangle.js';
export type { InlineOpaque, InlineDecision } from './core/passes/force-inline.js';

/** Identifier-mangling plugin: renames the authored vocabulary to short names, and returns
 *  the mapping so a production driver log can be read back.
 *
 *  It renames helper function names including the injected `df64_` emulation library, module
 *  constants, the params of ordinary helpers, and every local. Names
 *  come from a bijective base-52 pool, `a`, `b`, through `Z`, then `aa`. One pool names the
 *  module scope, and a fresh pool names each function's own scope, so the short end of the
 *  alphabet is reused in every function instead of the counter climbing. That reuse is where
 *  the bytes are, since the optimizer's own generated temporaries are the heaviest identifier
 *  cost in the shipped text.
 *
 *  Five things are never renamed, because each is an ABI name someone outside the shader
 *  resolves by:
 *
 *  - entry-point names, which a pipeline names in `entryPoint`;
 *  - entry-point param names, because a non-struct entry param is the GLSL varying name, and
 *    the fragment side spells it from the param while the vertex side spells the same varying
 *    from its return struct's field name, in a separate emit call, so renaming one side links
 *    to nothing. Helper params have no such reader and are renamed;
 *  - binding names, the fp64 guard binding included, which hosts resolve by name;
 *  - struct names, since {@link reflect} gives a host each struct of the module by name, and one
 *    can be a GLSL uniform block tag;
 *  - struct field names, which std140 packing and the vertex-to-fragment varying link both
 *    read by name.
 *
 *  So a host driven by {@link reflect} binds unchanged. The name of a struct that only the
 *  shader's own functions use is therefore readable in the shipped text too. So is the name of a
 *  helper function, a constant or a local that made the compiler respell a name of the host, as a
 *  function `uv` beside an entry parameter `uv` does.
 *
 *  Renaming is deterministic per module, in declaration order, which the two GLSL stage emits
 *  depend on: they are separate calls, and a program links only if both agree on the shared
 *  names.
 *
 *  Pass a `Map` as `renames` and it receives the authored-to-emitted mapping, the table
 *  {@link decodeShaderLog} inverts. A function-scoped entry is keyed `authoredFn.authoredName`,
 *  since those names are reused. Keep the map out of the shipped bundle.
 *
 *  A module containing a raw statement is returned unchanged, with an empty rename map: raw
 *  text can reference any name textually, nothing reads into it, and a rename around it would
 *  break the reference. One raw statement therefore makes this a no-op for the whole module.
 *
 *  It runs in the IR stage.
 *
 *  Exported from `typeshade/emit-prod`.
 *
 *  @param opts - `renames`, a map to receive the authored-to-emitted table.
 *  @returns the plugin, for an emit call's `plugins` array.
 *
 *  @example
 *  ```ts
 *  import { mangle, minify } from 'typeshade/emit-prod'
 *  import { emitModule } from 'typeshade'
 *
 *  const renames = new Map<string, string>()
 *  const wgsl = emitModule(MODULE, { plugins: [mangle({ renames }), minify()] })
 *  ```
 *
 *  @see {@link obfuscate} for the standard preset.
 *  @see {@link decodeShaderLog} for reading a driver log through the map.
 */
export function mangle(opts?: { renames?: Map<string, string> }): EmitPlugin {
  return manglePlugin(opts?.renames);
}

/** Text-minification plugin: compacts the emitted string without changing what it means.
 *
 *  It lexes the text and re-emits the token stream, writing a separator only where leaving it
 *  out would merge the boundary. That is decided by re-lexing the pair and checking the first
 *  token is still the first token, the same maximal-munch rule the real compilers apply, so
 *  one rule covers every operator pair: `a- -b` keeps its space, while `)->f32` and `a=b*c`
 *  lose theirs. Neither language has string literals, so a `//` always starts a comment and
 *  whitespace is never significant inside a token, which is what makes the rule sound.
 *
 *  Comments go, line comments and block comments alike. Preprocessor directives keep their own
 *  line, since `#version` and `#extension` must sit on one, with internal runs collapsed to a
 *  single space. A trailing comma before a closer is dropped.
 *
 *  Numeric literals are canonicalised losslessly. Leading zeros of the integer part, trailing
 *  zeros of the fraction, a `+` and leading zeros in the exponent, and a `.` made redundant by
 *  an exponent all go: `0.500` becomes `.5`, `1.0` becomes `1.`, `1.0e-07` becomes `1e-7`. The
 *  exponent spelling is taken wherever the fixed form pays for zeros, `.0001` becomes `1e-4`
 *  and `1000000.` becomes `1e6`, which is exact because only the decimal point moves. No
 *  significand digit is ever dropped, and a float with no exponent always keeps its `.`, since
 *  `1` is an integer in WGSL.
 *
 *  `{ numbers: 'f32' }` goes further and re-spells a float as the shortest decimal that rounds
 *  to the same f32. `0.800000011920929` is the f64 printout of the f32 nearest 0.8, and `.8`
 *  loads identical bits where WGSL reads it as an f32. A literal of a WGSL operation on
 *  constants keeps its digits, since WGSL computes that as an abstract float, which is wider:
 *  `tan(1.5707000494003296)` and `tan(1.5707)` differ. The mode stands down to the lossless
 *  canonicalisation for any shader whose token stream mentions `f16`, where the context may
 *  not be f32. `{ numbers: false }` leaves literals exactly as emitted, which is what you want
 *  when diffing against a hand-checked baseline.
 *
 *  The plugin also writes a scalar module constant at its uses, and drops the declaration,
 *  where that is shorter in total. It does so after every plugin's IR stage, so the names it
 *  measures are the final ones. It keeps a constant that text outside can read (a fragment emit,
 *  a module with no entry point, a raw statement or a host symbol), one that an attribute or
 *  another declaration reads, and in WGSL one in an operator or a built-in call whose value
 *  operands are all literals or `i32` and `f32` constants (a shift has one value operand, its
 *  left). A unary minus over a constant does not by itself keep it, so `-K` is written. Also
 *  without `mangle()`, host text joined to a full module with an entry cannot read a constant
 *  written this way. The text pass is idempotent.
 *
 *  {@link minifyShaderText} is the text pass alone, for a string you already hold.
 *
 *  Exported from `typeshade/emit-prod`.
 *
 *  @param opts - `numbers`: `true` for the lossless canonicalisation (the default), `'f32'` for
 *    the shortest f32-exact spelling, `false` to leave literals alone.
 *  @returns the plugin, for an emit call's `plugins` array.
 *
 *  @example
 *  ```ts
 *  import { minify } from 'typeshade/emit-prod'
 *  import { emitGlslModule } from 'typeshade'
 *
 *  const fs = emitGlslModule(MODULE, 'fragment', { plugins: [minify({ numbers: 'f32' })] })
 *  ```
 *
 *  @see {@link minifyShaderText} for the function behind it.
 *  @see {@link obfuscate} for the preset that includes it.
 */
export function minify(opts?: MinifyOptions): EmitPlugin {
  return minifyPlugin(opts);
}

const holdsAutoVars = (m: ModuleDecl): boolean =>
  autoVars(m).funcs.some((f, i) => f !== m.funcs[i]);

/** Call-graph-flattening plugin: inlines every helper it can at all its call sites, so those
 *  functions vanish from the output and a reader has no structure left to follow.
 *
 *  A single-return helper inlines by expression substitution, its body becoming the expression
 *  at each call. A multi-statement helper with a single exit inlines by lifting its statements
 *  into the caller ahead of the call, in the order the call would run them, with each argument
 *  bound once to a new local. On WGSL, an object that the helper only reads is read in place,
 *  with each index of its place bound once. The lifted prelude may contain control flow.
 *
 *  What it leaves alone: entry points and recursive functions, always; a helper whose body it
 *  cannot lift, which is one with a second exit, with a `break` or `continue` that would bind
 *  to the caller's loop, with a `discard`, or with a raw statement; a multi-statement helper
 *  that writes a parameter, which is a struct, a class instance or an array it changes for its
 *  caller, since a local copy of the argument would take those writes; one that takes an object
 *  by pointer and writes the variable that holds it by name, or runs a barrier; and, at the default
 *  `opaque: 'keep'`, a helper of the compiler that carries a do-not-optimize flag. Those are the
 *  injected `df64_` emulation library and the function that stands for `x ** 0.` in WGSL.
 *
 *  `opaque` is the one axis, and its three values are a ladder. `'keep'` never touches an
 *  opaque helper, so the emit of a module that has no other helper does not move. `'single-call'` also unlocks an opaque
 *  helper with exactly one call site, where removing the declaration and its one call
 *  duplicates nothing. `'all'` unlocks every one, so the emulation library leaves the output
 *  entirely and the call graph really does disappear, at five to twenty-seven times the emitted
 *  bytes.
 *  Values are unchanged at every setting. `maxGrowth` caps the module's operation count, as
 *  a multiplier of the count before any inlining, for every helper in every mode. Helpers are
 *  then taken one at a time, fewest call sites first. One with a single call site is inlined
 *  wherever the inliner can, since that makes no second copy of its body. So `0` inlines only
 *  those, and `1` also takes a helper that does not raise the count. Omitted, it is unlimited.
 *
 *  After the inlining it splits an object that only its fields are read from into one local for
 *  each field, and folds the constants that are left. It is not a size win: a helper called from
 *  several sites is duplicated at each, though a value the copies share is computed once. In
 *  WGSL, as after any IR plugin that changes the module, a constant is read from a `let` where
 *  WGSL would compute it in another precision, or would refuse it as an integer divisor or a
 *  shift amount.
 *
 *  It runs in the IR stage, so place it before {@link mangle} in the array. It is opt-in and
 *  not part of {@link obfuscate}, so no existing output moves.
 *
 *  Exported from `typeshade/emit-prod`.
 *
 *  @param opts - `opaque` to unlock the emulation library, `maxGrowth` to cap the module's
 *    operation count, and `report` to receive one decision per helper considered: with
 *    `maxGrowth` every candidate, without it each flagged helper under `opaque: 'all'`.
 *  @returns the plugin, for an emit call's `plugins` array.
 *
 *  @example
 *  ```ts
 *  import { inline, obfuscate } from 'typeshade/emit-prod'
 *  import { emitModule } from 'typeshade'
 *
 *  const wgsl = emitModule(MODULE, { plugins: [inline(), ...obfuscate()] })
 *  ```
 *
 *  @see {@link InlineDecision} for what `report` collects.
 *  @see {@link obfuscate} for the preset it goes in front of.
 */
export function inline(opts?: {
  opaque?: InlineOpaque;
  maxGrowth?: number | undefined;
  report?: InlineDecision[] | undefined;
}): EmitPlugin {
  const opaque = opts?.opaque ?? 'keep';
  return {
    name: 'inline',
    transformIR: (m) => {
      const flat = inlineModule(m, opaque, { maxGrowth: opts?.maxGrowth, report: opts?.report });
      return flat === m || holdsAutoVars(m)
        ? flat
        : settleConstExprs(smoothstepEqualEdges(constFold(foldInlinedStructs(flat)), 'constant'));
    },
  };
}

/** Type-name aliasing plugin: gives each heavily used type a one-character name, declares it
 *  once, and rewrites every spelling of it, constructor position included.
 *
 *  Each target has its own spelling for the declaration. WGSL takes `alias A=vec2<f32>;`, and
 *  GLSL ES 3.00 takes `#define A vec2`. Both accept the short name everywhere the type was
 *  spelled, so `A(1.,2.)` is a constructor call on either.
 *
 *  Type names are the heaviest identifiers {@link mangle} may not touch, since both languages
 *  reserve them, and after mangling they are the largest remaining category in the shipped
 *  text.
 *
 *  A spelling must pay for its own declaration or it is skipped, so a type used once, a lone
 *  `mat4x3<f32>`, is left alone.
 *
 *  Alias names are drawn only from spellings that occur nowhere else in the text. A GLSL
 *  `#define` is textual and module-wide, so a name that already exists as an identifier would
 *  be captured by the macro.
 *
 *  A type token carrying a precision qualifier is never rewritten, because macro expansion
 *  inside a `precision` statement is a corner not worth the two lines it would save.
 *
 *  The pass splices by token offset, so it composes in either order with {@link minify} and
 *  leaves the rest of the formatting untouched. It reports `type` to `alias` into the same
 *  `renames` map {@link mangle} fills, in the same authored-to-emitted direction, so one map
 *  decodes both.
 *
 *  It runs in the text stage.
 *
 *  Exported from `typeshade/emit-prod`.
 *
 *  @param opts - `renames`, the same map {@link mangle} takes.
 *  @returns the plugin, for an emit call's `plugins` array.
 *
 *  @example
 *  ```ts
 *  import { mangle, aliasTypes } from 'typeshade/emit-prod'
 *  import { emitModule } from 'typeshade'
 *
 *  const renames = new Map<string, string>()
 *  const wgsl = emitModule(MODULE, { plugins: [mangle({ renames }), aliasTypes({ renames })] })
 *  ```
 *
 *  @see {@link decodeShaderLog} for reading a log through the shared map.
 */
export function aliasTypes(opts?: { renames?: Map<string, string> }): EmitPlugin {
  let hostNames: readonly string[] = [];
  return {
    name: 'alias-types',
    transformIR: (m) => {
      hostNames = (m.externs ?? []).map((x) => hostNameOf(x.name));
      return m;
    },
    transformText: (code) => aliasSparing(hostNames, code, opts?.renames),
  };
}

/** Pruning plugin: drops the declarations that the shipped text does not need. It has two parts.
 *
 *  In the IR stage it drops each module constant that no function, module variable or kept
 *  constant reads. As the text is assembled, after every IR stage, it leaves out of WGSL each
 *  struct that no function, binding, variable, kept constant or kept struct names. The module
 *  and `reflect()` keep it, so a text plugin does not find its name. A module keeps every
 *  constant and struct when it has no entry point, a raw statement, or a global or function of
 *  the host, since outside text can then name one. `emitModuleFragment` keeps every struct.
 *
 *  In the text stage it also drops redundant forward prototypes, on GLSL ES 3.00 only.
 *
 *  A prototype is redundant exactly when the definition already declares the function at every
 *  one of its uses, which is decidable from the token stream, and those are the ones this
 *  drops. It keeps three kinds, each because it cannot prove the prototype is redundant: a
 *  function with no definition in this text, which is an extern body the host splices in; a
 *  call that appears before the definition; and a declarator whose shape it does not
 *  recognise.
 *
 *  On source the GLSL backend authored, this usually finds nothing, since the backend
 *  topologically sorts its own function section and emits a prototype only where the call
 *  graph forces one. It earns its place on the GLSL the backend did not author: hand-written
 *  raw text, host-spliced fragments, and the backend's own fallback when it cannot sort, which
 *  a raw helper body triggers by hiding its calls from the IR walk.
 *
 *  Place it before {@link mangle}, so that a dropped constant takes no short name.
 *
 *  Exported from `typeshade/emit-prod`.
 *
 *  @returns the plugin, for an emit call's `plugins` array.
 *
 *  @example
 *  ```ts
 *  import { prune, minify } from 'typeshade/emit-prod'
 *  import { emitGlslModule } from 'typeshade'
 *
 *  const fs = emitGlslModule(MODULE, 'fragment', { plugins: [prune(), minify()] })
 *  ```
 *
 *  @see {@link obfuscate} for the preset that includes it.
 */
export function prune(): EmitPlugin {
  return {
    name: 'prune-prototypes',
    transformIR: dropUnreadConstants,
    declared: dropUnreadStructs,
    transformText: pruneRedundantPrototypes,
  } satisfies DeclaringPlugin as EmitPlugin;
}

/** The standard production preset. It expands, in order, to
 *  `[prune(), mangle(opts), aliasTypes(opts), minify({ numbers: 'f32' })]`: drop the unread
 *  constants and structs and the redundant GLSL prototypes, rename the authored vocabulary,
 *  shorten the type names mangling may not rename, then compact the text with f32-exact
 *  literals. Pair it with `parens: 'minimal'` for the smallest shipped shader.
 *
 *  Plugins fire in two stages. First every plugin's `transformIR` runs, in array order, then
 *  `minify` writes short constants, and the module is assembled into text. After that, every
 *  plugin's `transformText` runs over the text, in array order. So {@link inline}, {@link prune}
 *  and {@link mangle} act on the IR in the order you list them, ahead of every text stage, and
 *  `inline()` in front of the spread is ordered correctly.
 *
 *  Exported from `typeshade/emit-prod`.
 *
 *  @param opts - `renames`, the map both {@link mangle} and {@link aliasTypes} report into.
 *  @returns the four plugins, in order, to spread into a `plugins` array.
 *
 *  @example
 *  ```ts
 *  import { obfuscate, decodeShaderLog } from 'typeshade/emit-prod'
 *  import { emitGlslModule } from 'typeshade'
 *
 *  const renames = new Map<string, string>()
 *  const fs = emitGlslModule(MODULE, 'fragment', {
 *    parens: 'minimal',
 *    plugins: obfuscate({ renames }),
 *  })
 *  console.error(decodeShaderLog(driverLog, renames))
 *  ```
 *
 *  @see {@link inline} for the opt-in plugin that goes in front of it.
 *  @see {@link semanticDiff} for asserting the production emit is the development one.
 */
export function obfuscate(opts?: { renames?: Map<string, string> }): EmitPlugin[] {
  return [prune(), mangle(opts), aliasTypes(opts), minify({ numbers: 'f32' })];
}
