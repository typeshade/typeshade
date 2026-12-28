import type { Expr, FuncDecl, ModuleDecl } from '../ir/nodes.js';
import { plainParam } from './grad/plain-param.js';
import { gradReverse } from './grad-reverse.js';
import { hostWrites } from './effects/host-state.js';
import { reachesHost } from './host-calls.js';
import { isolateHostSymbols } from './host-symbols.js';
import { derivedWithNoLoss } from './grad/double-flow.js';
import { refuse, shown } from './grad/refusal.js';
import { isDiffType } from './grad/tangent-types.js';
import { GradContext } from './grad/tangent-transform.js';
import { seedFor } from './grad/seed.js';

export { refuse };

/** Options for {@link grad}.
 *
 *  Exported from `typeshade`. */
export interface GradOptions {
  /** The name of the generated function. Defaults to `<fn>_d_<param>` in forward mode and
   *  `<fn>_vjp` in reverse mode. */
  readonly name?: string | undefined;
  /** The direction to differentiate along when the parameter is a vector: the generated
   *  function returns the directional derivative, the Jacobian times this vector. Required
   *  for a vector parameter in forward mode, refused for a scalar one and in reverse mode. */
  readonly direction?: readonly number[] | undefined;
  /** `'forward'` (the default) adds the derivative along one parameter, the Jacobian times a
   *  tangent. `'reverse'` adds the vector-Jacobian product with respect to every name of
   *  `wrt` at once: a function of the primal parameters and a seed `dy` of the result's type,
   *  which returns a struct with one field for each name. */
  readonly mode?: 'forward' | 'reverse' | undefined;
  /** Reverse mode: the number of checkpoint slots `C` each loop keeps in function memory.
   *  Defaults to 32. A loop of `N` iterations is saved every `ceil(N / C)` iterations, and
   *  for `N` up to `C²` its body runs about three times forward and once backward. */
  readonly checkpoints?: number | undefined;
  /** Reverse mode: author-written adjoints, by function. `{ g: 'g_adjoint' }` makes every
   *  call to `g` take its adjoint from `g_adjoint(g's parameters…, dy)`, which returns a struct
   *  with a field of the same name and type for each float parameter of `g`. It is the escape
   *  hatch for a recurrence the author can invert. {@link gradCheck} holds it as it holds a
   *  generated adjoint. */
  readonly custom?: Readonly<Record<string, string>> | undefined;
}

/** What {@link grad} returns: the module with the derivative function added, and its name.
 *
 *  Exported from `typeshade`. */
export interface GradResult {
  /** The input module plus the derivative function and the helpers it calls. */
  readonly module: ModuleDecl;
  /** The name of the derivative function in {@link GradResult.module}. */
  readonly name: string;
  /** Reverse mode only: for each name of `wrt`, the field of the returned struct that holds
   *  its adjoint. */
  readonly adjoints?: Readonly<Record<string, string>>;
  /** Reverse mode only: the bytes of function memory the derivative's tape takes in one
   *  invocation, its tape slots, branch records, loop counters and checkpoint slots, with
   *  the deepest chain of helpers it calls. No other memory is allocated for it. */
  readonly tapeBytes?: number;
}

/** Differentiate a function of a module and add the derivative as a new function.
 *
 *  In forward mode (the default) the new function takes the same parameters as `fn` and
 *  returns `d fn / d param` at them, with the type of `fn`'s result. In reverse mode
 *  (`opts.mode: 'reverse'`) `wrt` is a list of names, and the new function takes the same
 *  parameters followed by a seed `dy` of the result's type. It returns a struct with one field
 *  for each name `x` of `wrt`, holding `dy · d fn / d x`, so one call gives the gradient with
 *  respect to every name. A loop runs under a checkpoint schedule in function memory
 *  (`opts.checkpoints`), and `tapeBytes` reports its size.
 *
 *  Both modes differentiate `f32`, float-vector and float-matrix arithmetic, the
 *  component-wise builtins (`sin`, `exp`, `pow`, `mix`, `smoothstep`, `dot`, `length`,
 *  `normalize` and the rest), `if`, `switch` and `for`, and calls to other functions of the module. `floor`, `ceil`, `round`, `trunc`, `sign` and
 *  `step` have a zero derivative. A construct with no derivative rule, a texture sample, a
 *  derivative builtin or a conversion from an `f64` among them, is refused by name when it
 *  stands between the parameter and the result. So is a value that the result reads from a
 *  struct, an array, an optional value or a variable that another function writes.
 *
 *  Exported from `typeshade`.
 *
 *  @param m - the module holding `fn`.
 *  @param fn - the name of the function to differentiate. It must return `f32`, an `f32`
 *    vector or an `f32` matrix.
 *  @param wrt - in forward mode, the name of the parameter to differentiate with respect to:
 *    an `f32`, or an `f32` vector with `opts.direction`. In reverse mode, one name or a list
 *    of names of `f32`, `f32` vector or `f32` matrix parameters.
 *  @param opts - the mode, the generated name and, for a vector parameter in forward mode,
 *    the direction.
 *  @returns the module with the derivative added, the derivative's name and, in reverse
 *    mode, the field of each adjoint.
 *  @throws `SD0118` when the function, the parameter or a construct the parameter reaches
 *    cannot be differentiated; the message names it.
 *
 *  @example
 *  ```ts
 *  import { compile, compileModule, grad } from 'typeshade'
 *
 *  const { module } = compile(`"use typeshade"
 *  export function f(x: f32, k: f32): f32 {
 *    return sin(k * x) * k
 *  }`)
 *  const d = grad(module, 'f', 'k')
 *  compileModule(d.module).fns[d.name]!(0.5, 2) // cos(1) * 0.5 * 2 + sin(1)
 *
 *  const r = grad(module, 'f', ['x', 'k'], { mode: 'reverse' })
 *  compileModule(r.module).fns[r.name]!(0.5, 2, 1) // { x: …, k: … }, the gradient
 *  ```
 */
export function grad(
  m: ModuleDecl,
  fn: string,
  wrt: string | readonly string[],
  opts?: GradOptions,
): GradResult {
  const writes = hostWrites(isolateHostSymbols(m));
  if (reachesHost(fn, writes))
    throw refuse(
      `"${fn}" reaches a function that the host's shader text supplies; grad does not differentiate it, which is not supported yet`,
    );
  if (opts?.mode === 'reverse') {
    if (opts.direction !== undefined)
      throw refuse(
        'reverse mode takes no direction: it returns the adjoint of every name of wrt for the seed dy',
      );
    const names = typeof wrt === 'string' ? [wrt] : wrt;
    return derivedWithNoLoss(
      m,
      fn,
      new Map(names.map((name) => [name, 'kept'])),
      Object.keys(opts.custom ?? {}),
      () => gradReverse(m, fn, names, opts.name, opts.checkpoints, opts.custom),
    );
  }
  if (typeof wrt !== 'string') {
    if (wrt.length !== 1)
      throw refuse(
        `forward mode differentiates with respect to one parameter; pass { mode: 'reverse' } to differentiate with respect to ${wrt.length} at once`,
      );
  }
  const param = typeof wrt === 'string' ? wrt : wrt[0]!;
  const f = m.funcs.find((g) => g.name === fn);
  if (f === undefined) throw refuse(`no function "${fn}" in the module`);
  if (!isDiffType(f.ret))
    throw refuse(
      `"${fn}" returns ${shown(f.ret)}; grad differentiates a function that returns f32, an f32 vector or an f32 matrix`,
    );
  const p = f.params.find((q) => q.name === param);
  if (p === undefined)
    throw refuse(
      `"${fn}" has no parameter "${param}"; it takes ${f.params.map((q) => q.name).join(', ') || 'none'}`,
    );
  const seed = seedFor(fn, param, p.type, opts?.direction);
  const name = opts?.name ?? `${fn}_d_${param}`;
  const taken = new Set(m.funcs.map((g) => g.name));
  if (taken.has(name))
    throw refuse(`the module already has a function "${name}"; pass another name as opts.name`);
  taken.add(name);
  const along = opts?.direction?.map((d) => (d === 0 ? 'none' : 'kept')) ?? 'kept';

  const ctx = new GradContext(m, taken);
  const env = new Map<string, Expr | null>();
  for (const q of f.params) env.set(q.name, q.name === param ? seed : null);
  const body = derivedWithNoLoss(m, fn, new Map([[param, along]]), [], () => ctx.transform(f, env));
  const out: FuncDecl = {
    name,
    params: f.params.map(plainParam),
    ret: f.ret,
    body,
    ...(f.allowEarlyReturn !== undefined ? { allowEarlyReturn: f.allowEarlyReturn } : {}),
    ...(f.lintDisable !== undefined ? { lintDisable: f.lintDisable } : {}),
  };
  return { module: { ...m, funcs: [...m.funcs, ...ctx.generated, out] }, name };
}
