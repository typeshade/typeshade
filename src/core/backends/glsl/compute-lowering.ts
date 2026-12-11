// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { ModuleDecl, FuncDecl, Expr, Stmt } from '../../ir/index.js';
import { u32T, f32T, vec4fT } from '../../ir/index.js';
import { mapChildren, mapStmtExpr } from '../../ir/visit.js';
import { ioAttrOf } from '../../ir/entry-io.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { analyzePortableKernel, isPortableComputeEntry } from '../../passes/portable-kernel.js';
import { rootVarref } from '../../passes/uniformity/places.js';
import { dslError } from '../../diagnostics/error.js';
import { declaredNames } from '../../passes/kernel-lower-ir/names.js';
import { freshLocal } from './fresh-local.js';

/** Rewrite a gather-only `@compute` module into a `@fragment` one that WebGL2 runs as a
 *  fullscreen draw into an `R32UI` target, one texel per invocation.
 *
 *  The rewrite:
 *  - turns the `@compute` entry into a `@fragment` entry and drops its workgroup size;
 *  - removes the `@builtin(global_invocation_id)` parameter and adds a `@builtin(position)`
 *    one, so `gid.x` becomes `u32(floor(position.x)) + u32(floor(position.y)) * width`,
 *    where `width` is the `.y` component of the module's first `uniform` binding;
 *  - turns the single `out[gid.x] = e` write to the `read_write` storage binding into
 *    `return e`, typed `u32` at `@location(0)`, and removes that binding;
 *  - turns an expression-less `return;` (the bounds guard) into `discard;`.
 *
 *  Read-only storage bindings are left in place; a full emit goes on to rewrite them as
 *  data textures, so a module this function returns is not yet ready to emit on its own.
 *
 *  @internal Exported, but not part of the supported surface. This pass runs inside
 *  {@link emitGlslModule}, {@link emitGlslStages} and {@link emitGlslFragment} whenever the
 *  compute entry is declared `portable: true` (or under the deprecated
 *  {@link GlslEmitOptions.emulateCompute} option); use that path.
 *
 *  @param m - a module with one `@compute` entry.
 *  @returns the rewritten module, with a `@fragment` entry and no `read_write` binding.
 *  @throws {@link UnsupportedFeatureError} (`SD0030`) when the module has no `@compute`
 *    entry, no `global_invocation_id` parameter, no `read_write` storage binding or no
 *    `uniform` binding, and when the kernel is not gather-only: a write at an index other
 *    than `gid.x`, more than one write to the output, or a use of `global_invocation_id`
 *    other than `.x`.
 *  @throws {@link TypeShadeError} `SD0111` instead of the above when the entry is declared
 *    `portable`: the portable-kernel check then reports every violation with its remedy at
 *    once, the same report both backends give. */
export function lowerComputeToFragment(m: ModuleDecl): ModuleDecl {
  const entry = m.funcs.find(
    (f) => f.stage === 'compute' || f.attrs?.some((a) => a.startsWith('@compute')),
  );
  if (!entry)
    throw new UnsupportedFeatureError('glsl-es300 compute-emul: no @compute entry in module');
  if (isPortableComputeEntry(entry)) {
    const tier = analyzePortableKernel(m, entry);
    if (!tier.ok) throw dslError('SD0111', tier.violations.join('; '));
  }
  const gid = entry.params.find((p) => ioAttrOf(p).builtin === 'global_invocation_id');
  if (!gid)
    throw new UnsupportedFeatureError(
      'glsl-es300 compute-emul: @compute entry has no @builtin(global_invocation_id) param',
    );
  const outBinding = m.bindings.find((b) => b.space === 'storage' && b.access === 'read_write');
  if (!outBinding)
    throw new UnsupportedFeatureError(
      'glsl-es300 compute-emul: no read_write storage output binding to map to the fragment colour output',
    );
  const uCount = m.bindings.find((b) => b.space === 'uniform');
  if (!uCount)
    throw new UnsupportedFeatureError(
      'glsl-es300 compute-emul: no uniform binding (u_count) to source the output-row width from',
    );

  const isGidX = (e: Expr): boolean =>
    e.op === 'member' && e.field === 'x' && e.base.op === 'param' && e.base.name === gid.name;

  const fragPosName = freshLocal('typeshade_frag_pos', [...declaredNames(m)]);
  const fragPos: Expr = { op: 'param', type: vec4fT, name: fragPosName };
  const u32floor = (f: 'x' | 'y'): Expr => ({
    op: 'call',
    type: u32T,
    fn: 'u32',
    args: [
      {
        op: 'call',
        type: f32T,
        fn: 'floor',
        args: [{ op: 'member', type: f32T, base: fragPos, field: f }],
      },
    ],
  });
  const width: Expr = {
    op: 'member',
    type: u32T,
    base: { op: 'varref', type: uCount.type, name: uCount.name },
    field: 'y',
  };
  const fidExpr: Expr = {
    op: 'binop',
    type: u32T,
    bop: '+',
    a: u32floor('x'),
    b: { op: 'binop', type: u32T, bop: '*', a: u32floor('y'), b: width },
  };

  const rE = (e: Expr): Expr => {
    if (isGidX(e)) return fidExpr;
    if (e.op === 'param' && e.name === gid.name)
      throw new UnsupportedFeatureError(
        `glsl-es300 compute-emul: global_invocation_id used other than '.x' — only a 1-D linear invocation index is supported`,
      );
    return mapChildren(e, rE);
  };

  let writes = 0;
  const rS = (s: Stmt): Stmt => {
    if (s.s === 'assignOp' && rootVarref(s.target) === outBinding.name)
      throw new UnsupportedFeatureError(
        `glsl-es300 compute-emul: output write '${outBinding.name}[…]' is a compound assignment, which reads the output; a read of the output is not supported yet in the fragment form of a compute entry`,
      );
    if (
      s.s === 'assign' &&
      s.target.op === 'index' &&
      s.target.base.op === 'varref' &&
      s.target.base.name === outBinding.name
    ) {
      writes++;
      if (!isGidX(s.target.idx))
        throw new UnsupportedFeatureError(
          `glsl-es300 compute-emul: output write '${outBinding.name}[…]' is not at the invocation index (scatter / non-gather kernel unsupported)`,
        );
      return { s: 'return', expr: rE(s.expr) };
    }
    if (s.s === 'return' && s.expr === undefined) return { s: 'discard' };
    return mapStmtExpr(s, rE, rS);
  };

  const newBody = entry.body.map(rS);
  if (writes !== 1)
    throw new UnsupportedFeatureError(
      `glsl-es300 compute-emul: expected exactly ONE output write to '${outBinding.name}', found ${writes} (only a gather-only single-output kernel maps to fragment-GPGPU)`,
    );

  const rewritten: FuncDecl = {
    ...entry,
    attrs: ['@fragment'],
    stage: 'fragment',
    workgroupSize: undefined,
    workgroupShape: undefined,
    portable: undefined,
    params: [
      { name: fragPosName, type: vec4fT, builtin: 'position' },
      ...entry.params.filter((p) => p !== gid),
    ],
    ret: u32T,
    retAttr: '@location(0)',
    body: newBody,
  };
  return {
    ...m,
    bindings: m.bindings.filter((b) => b !== outBinding),
    funcs: m.funcs.map((f) => (f === entry ? rewritten : f)),
  };
}
