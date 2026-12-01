import { abstractLiteralOf, isAbstractRead, noteIntegerRead } from '../../abstract-const.js';
import ts from 'typescript';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T, u32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../source-file.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { foldNumericLit } from '../../lit-coerce.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';

/** The gather component folded to a literal: a written number, or a module `const` whose value
 *  is a scalar. WGSL takes any const-expression (wgsl.txt:23916-23925); these two are the ones
 *  this surface can prove. */
export function foldConstComponent(arg: Expr, scope: LoweringScope): Expr {
  if (arg.op === 'constref') {
    const binding = scope.resolve(arg.name);
    if (binding?.kind === 'module' && typeof binding.constValue === 'number') {
      return { op: 'lit', type: arg.type, value: binding.constValue };
    }
  }
  return foldNumericLit(arg);
}

/** The element a texture argument carries, by the one name the messages use: the scalar of a
 *  scalar, the element of a vector, and `f64` for both emulated-double kinds, which no texture
 *  builtin has an overload for on either target. */
function elemNameOf(t: ShaderType): string {
  return t.kind === 'scalar'
    ? t.scalar
    : t.kind === 'vec'
      ? t.elem
      : t.kind === 'f64' || t.kind === 'vec64'
        ? 'f64'
        : authorTypeText(t);
}

/** The coordinate a texture is addressed by has the width its `dim` decides — a `vec2` on a 2d
 *  texture (and on the array, whose layer is a separate argument), a `vec3` DIRECTION on a cube
 *  and a `vec3` on a 3d texture — and the gradients of `textureSampleGrad` have the same width
 *  (roadmap 0.4 item 12). Both targets refuse the wrong width ("no matching call" on Tint, "no
 *  matching overloaded function" on a WebGL2 driver), so this says it first, at the argument.
 *
 *  The ELEMENT is checked here too (#145). It used to be left to `tsc` through the ambient lib,
 *  and the compiler is not always reached through an editor: `textureSample(t, s, vec2i(0, 0))`
 *  emitted `textureSample(t, s, vec2<i32>(0, 0))` and `textureLoad(t, vec2(0., 0.), 0)` emitted
 *  a float coordinate, both of which Tint refuses ("no matching call"). A sampled read takes a
 *  normalised `f32` coordinate (wgsl.txt:24435 and the `textureSample*` overloads); a texel
 *  fetch — `textureLoad` and `textureStore`, sampled or storage — takes a whole texel, "C is
 *  i32, or u32" (wgsl.txt:24129, 25342). A bare numeric LITERAL is exempt: it lowers to an f32
 *  on this surface and the retarget below (`intArg`) gives it the type the call needs. */
export function vecArg(
  id: string,
  tex: Extract<ShaderType, { kind: 'texture' | 'depth-texture' | 'storage-texture' }>,
  arg: Expr,
  node: ts.Expression,
  what: 'coordinate' | 'gradient',
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const want =
    tex.dim === '1d'
      ? 1
      : tex.dim === '2d' || tex.dim === '2d-array' || tex.dim === '2d-ms'
        ? 2
        : 3;
  // A 1d texture (roadmap 0.4 item 12) is addressed by ONE number: an f32 to sample, an integer
  // to fetch. An emulated double counts as the width it has — `f64` is a scalar and `vec64` a
  // vector here — so a `vec2f64` coordinate on a 2d texture is answered by the ELEMENT check
  // below, which is what is wrong with it, rather than by a width message about a width that
  // is right.
  const n =
    arg.type.kind === 'vec' || arg.type.kind === 'vec64'
      ? arg.type.n
      : arg.type.kind === 'scalar' || arg.type.kind === 'f64'
        ? 1
        : 0;
  if (n !== want) {
    const shape =
      want === 1
        ? `single ${id === 'textureLoad' ? 'integer' : 'f32'} ${what}`
        : (tex.dim === 'cube' || tex.dim === 'cube-array') && what === 'coordinate'
          ? 'vec3 direction'
          : `vec${want} ${what}`;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} on a ${authorTypeText(tex)} takes a ${shape}; got ${authorTypeText(arg.type)}.`,
      TS_CODES.TEXTURE_ARGUMENT,
    );
    return false;
  }
  // A texel fetch is by whole texel, every other read by normalised coordinate; a gradient is
  // a rate of change of the latter, so it is float whatever the call.
  const wantInt = what === 'coordinate' && (id === 'textureLoad' || id === 'textureStore');
  const elem = elemNameOf(arg.type);
  const ok = wantInt ? elem === 'i32' || elem === 'u32' : elem === 'f32';
  // A bare number in an INTEGER slot is retargeted, not refused: `textureLoad(t, 3, 0)` on a 1d
  // texture is the form the surface spells, and `intArg` below turns the f32 lit into the i32
  // the call takes. The exemption is only sound where that retarget follows. It used to test
  // the FOLDED value and apply to the float slots too, where nothing retargets: `u32(2)` folded
  // to a lit, skipped the check, and `textureSample(ramp, smp, u32(2))` emitted `2u` on a 1d
  // texture — "no matching call" on Tint, with no diagnostic here. (`i32(2)` survived only
  // because the writer spells an i32 lit bare, which WGSL reads as abstract-int.)
  if (ok || (wantInt && isBareNumber(node))) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    wantInt
      ? `${id} on a ${authorTypeText(tex)} takes an integer ${what}, an i32 or a u32; got ` +
          `${authorTypeText(arg.type)}.`
      : `${id} on a ${authorTypeText(tex)} takes an f32 ${what}; got ${authorTypeText(arg.type)}.`,
    TS_CODES.TEXTURE_ARGUMENT,
  );
  return false;
}

/** Whether the author wrote a bare number here: a numeric literal, or one behind a unary sign.
 *
 *  This is the shape the retargets below act on, and it is asked of the SOURCE rather than of
 *  the folded value because `foldNumericLit` also folds an explicit cast: `i32(0)` folds to the
 *  literal 0, so retargeting on the folded value silently deleted a cast the author wrote and
 *  emitted `0.0` for `textureSampleLevel(t, s, uv, i32(0))` — while refusing the same mistake
 *  spelled `const l: i32 = 0`. A bare `0` has no type of its own on this surface and is the
 *  call's to type; `i32(0)` says what it is, and is answered like any other i32. */
function isBareNumber(node: ts.Expression): boolean {
  const inner = ts.isPrefixUnaryExpression(node) ? node.operand : node;
  // A constant of no fixed type is read as its written number (change 0134 item 2).
  return ts.isNumericLiteral(inner) || isAbstractRead(inner);
}

/** The source the author wrote for an argument, for the "Write f32(l)." half of a refusal.
 *  Normalised to one line and cut short, so a long expression cannot smear the message across
 *  the terminal; the span already points at the argument itself. */
function argText(node: ts.Expression, sourceFile: ts.SourceFile): string {
  const text = node.getText(sourceFile).replace(/\s+/g, ' ').trim();
  return text.length > 24 ? `${text.slice(0, 24).trimEnd()}…` : text;
}

/** A `level`, `bias` or `depth_ref`: the texture arguments WGSL types `f32` (wgsl.txt:25081,
 *  24615, 24734), where a layer and a mip level of a fetch are integers.
 *
 *  `intArg` below has always retargeted a whole-number literal, so `textureSampleLevel(t, s, uv,
 *  0)` was never the bug. The bug was a VARIABLE: `const l: i32 = 2` reached the backend
 *  untouched and emitted `textureSampleLevel(t, s, p.xy, 2)`, which Tint refuses. An integer
 *  literal is still retargeted here; anything else has to be an f32 already.
 *
 *  That covers the EMULATED DOUBLE too, which #151 found separately: an `f64` is a pair of f32
 *  words after the fp64 pass and no `textureSampleLevel` overload takes one on either target,
 *  so it used to be accepted here and refused by that pass as a span-less SD0041 at emit, after
 *  the call the author wrote was gone. It is not an `f32`, so it falls to the refusal below and
 *  is named at the argument with the narrow that makes it legal. */
export function floatArg(
  id: string,
  arg: Expr,
  node: ts.Expression,
  what: string,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const lit = foldNumericLit(arg);
  // A literal already typed f32 is returned AS WRITTEN, not as the folded lit: folding a
  // negated literal would rewrite `-1.0` and move the emit for no reason.
  if (isBareNumber(node) && lit.op === 'lit' && typeof lit.value === 'number')
    return typeKey(lit.type) === 'f32' ? arg : { op: 'lit', type: f32T, value: lit.value };
  if (typeKey(arg.type) === 'f32') return arg;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${id} ${what} must be an f32; got ${authorTypeText(arg.type)}. Write f32(${argText(node, sourceFile)}).`,
    TS_CODES.TEXTURE_ARGUMENT,
  );
  return undefined;
}

/** A layer or mip-level argument, retyped when it is a bare whole number and REPORTED when it
 *  is a number that cannot be one.
 *
 *  A number written without a decimal point lowers to an f32 on this surface, and WGSL's
 *  `textureLoad` and array sampling take INTEGERS — `textureLoad(t, c, 0.0)` is rejected. An
 *  argument that is not a literal at all is returned as it is, and one that is already an
 *  integer likewise.
 *
 *  A fractional or negative literal is the case this used to wave through, on the claim that a
 *  check downstream would report it. There is none: `textureLoad(t, c, 2.5)`,
 *  `textureLoad(t, c, -1)` and `textureSample(atlas, smp, uv, 1.5)` emitted with zero
 *  diagnostics, Tint refused the WGSL, and GLSL silently rounded — the exact divergence the
 *  EDSL's own layerArg/levelArg raise SD0015 for. Reported here, at the argument, with the
 *  divergence named.
 *
 *  A non-literal is no longer waved through either (#145): `const l: f32 = 1.` as a layer
 *  emitted `textureSampleLevel(t, s, p.xy, 1.0, 0.0)` and `textureLoad(t, c, si)` with an f32
 *  `si` emitted a float sample index, both refused by Tint ("no matching call") and both
 *  silently rounded by GLSL ES 3.00. */
export function intArg(
  id: string,
  arg: Expr,
  node: ts.Expression,
  want: ShaderType,
  what: string,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  // An emulated double is not a literal, so it used to sail through every check below and
  // reach emit as a span-less SD0041. It needs its own message: this slot wants an INTEGER,
  // so `f32(x)` alone is not the fix — the pass has no f64 → i32 body either, which makes
  // the narrow a two-step one (#151).
  if (arg.type.kind === 'f64' || arg.type.kind === 'vec64') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A texture ${what} must be an i32 or u32; got ${authorTypeText(arg.type)}. An emulated double ` +
        `narrows to f32 first, so write i32(f32(x)).`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  // A NEGATED literal is a unop, not a lit, and reached the backend as `-(1.0)`. Folded first
  // so the range check below sees the number the author wrote.
  const lit = foldNumericLit(abstractLiteralOf(arg) ?? arg);
  if (!isBareNumber(node) || lit.op !== 'lit' || typeof lit.value !== 'number') {
    const key = typeKey(arg.type);
    if (key === 'i32' || key === 'u32') return arg;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} ${what} must be an i32 or a u32; got ${authorTypeText(arg.type)}. ` +
        `Write ${authorTypeText(want)}(${argText(node, sourceFile)}).`,
      TS_CODES.TEXTURE_ARGUMENT,
    );
    return undefined;
  }
  const v = lit.value;
  // A constant of no fixed type is read as this integer (change 0134 item 2).
  noteIntegerRead(node, typeKey(want) === 'u32' ? 'u32' : 'i32');
  // Negative is refused whatever the target type. A layer is typed i32 because that is the
  // overload WGSL's array sampling takes, not because -1 means anything: both it and a mip
  // level are indices into memory that starts at 0.
  if (!Number.isInteger(v) || v < 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `A texture ${what} must be a whole number of 0 or more, got ${String(v)}. ` +
        `WGSL rejects a fractional or negative one and GLSL ES 3.00 silently rounds it, ` +
        `so the two targets would disagree.`,
      TS_CODES.TEXTURE_ARGUMENT,
    );
    return undefined;
  }
  if (typeKey(lit.type) === 'i32' || typeKey(lit.type) === 'u32') return lit;
  return { op: 'lit', type: want, value: v };
}

/** `textureDimensions(t)` or `textureDimensions(t, level)` (#147, wgsl.txt:23649). The level
 *  is optional and is an INTEGER: WGSL types it `i32` or `u32`, and the GLSL column already
 *  spells the 2-argument form as `textureSize(t, int(level))`, so nothing new is needed on
 *  either target — the front end simply refused the second argument as an arity error.
 *
 *  Measured accepted on Tint (`textureDimensions(t, 0)` and with a `u32` variable) and on a
 *  WebGL2 driver (`uvec2(textureSize(t, int(0)))`, and with a non-constant level).
 *
 *  Returns the arguments to emit, or undefined when it has reported. */
export function dimsArgs(
  id: string,
  args: readonly Expr[],
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr[] | undefined {
  if (args.length === 1) return [...args];
  if (args.length !== 2) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} on a ${authorTypeText(args[0]!.type)} expects 1 argument(s), or 2 with an explicit mip ` +
        `level, got ${args.length}.`,
      TS_CODES.ARITY_MISMATCH,
    );
    return undefined;
  }
  const level = intArg(
    id,
    args[1]!,
    node.arguments[1]!,
    u32T,
    'mip level',
    sourceFile,
    diagnostics,
  );
  return level ? [args[0]!, level] : undefined;
}

/** One arity check, with the message naming what the texture's own shape requires — an array
 *  texture takes the extra layer argument, so the expected count is not a property of the
 *  function name alone. */
export function arity(
  id: string,
  args: readonly Expr[],
  want: number,
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (args.length === want) return true;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `${id} on a ${authorTypeText(args[0]!.type)} expects ${want} argument(s), got ${args.length}.`,
    TS_CODES.ARITY_MISMATCH,
  );
  return false;
}
