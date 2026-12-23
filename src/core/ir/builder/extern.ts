import type { ShaderType, KeyOf } from '../types.js';
import type { ExternFnDecl, ExternVarDecl } from '../nodes.js';
import { externRef, type Node, type NodeLike, type ReadonlyNode } from '../node.js';
import { makeCallFactory } from './call-factory.js';

/** The parameter record {@link externFn} takes: a plain map from parameter name to
 *  {@link ShaderType}, in declaration order. An extern function is only ever called, never
 *  used as a pipeline entry point, so its record carries no stage attribute and no struct
 *  handle. {@link FnParamSpec} is the richer record `fn()` accepts.
 *
 *  Exported from `typeshade`, `typeshade/core/ir`.
 *
 *  @example
 *  ```ts
 *  import { type ParamSpec } from 'typeshade'
 *  import { externFn, f32T, vec2fT } from 'typeshade/core/ir'
 *
 *  const WARP_PARAMS = { x: f32T, y: f32T, scale: f32T } satisfies ParamSpec
 *  export const warp = externFn('warp', WARP_PARAMS, vec2fT)
 *  ```
 */
export type ParamSpec = Record<string, ShaderType>;
/** A typed call-only handle for a function whose definition is provided elsewhere: the
 *  forward-declaration counterpart to `fn()`. Use it when the callee cannot be an importable
 *  {@link FnHandle} at the caller's module-load time, for instance a function a host builds
 *  from configuration after the calling module has already authored its body. The handle
 *  carries only the signature (name, parameter types and return type), so the caller makes a
 *  typed call now, object-param `f({ a, b })` or positional `f(a, b)`, and the host links the
 *  body in at emit. The emitted node is a call by name. */
export type ExternFn<P extends ParamSpec, R extends ShaderType> = {
  /** Typed object-param call, with the same argument union as {@link FnHandle}: arguments
   *  are read, so read-only nodes (`Let` results, parameters) and raw numbers, lifted to the
   *  declared parameter type, are accepted. */
  (args: { readonly [K in keyof P]: ReadonlyNode<KeyOf<P[K]>> | number }): Node<KeyOf<R>>;
  /** Positional call. Arguments are matched to the parameters in declaration order. */
  (...args: NodeLike[]): Node<KeyOf<R>>;
  /** The declaration to hand `module({ externs })` when the host's shader text defines the
   *  function. A listed function is a host symbol: `reflect().requires` describes it, the
   *  optimizer keeps each call where it is written, and a target that reserves or predeclares
   *  the name spells it `name_`. */
  readonly decl: ExternFnDecl;
};
/** Forward-declare a callable whose real definition (`fn(...)`) is authored somewhere else,
 *  or built later than the caller's own module-load time (see {@link ExternFn}). Prefer a
 *  real `fn()` and its {@link FnHandle} whenever the callee is importable at the call site.
 *  `externFn` buys a typed call for the genuine forward-reference case, at a cost: the
 *  caller has no declaration to list in `module({ funcs })`, so the host that owns the body
 *  links it in at emit. Where that body is in the host's shader text, list `.decl` in
 *  `module({ externs })`.
 *
 *  Exported from `typeshade/core/ir`.
 *
 *  @param name - the callee's emitted name, which the linked-in definition must match. For a
 *    handle whose `.decl` is listed in `module({ externs })`, a target that reserves or
 *    predeclares the name writes it as `name_`, and the definition must have that name there.
 *  @param params - the parameter record, in declaration order.
 *  @param ret - the return type.
 *  @returns a callable handle carrying only the signature.
 *
 *  @example
 *  ```ts
 *  import { externFn, f32T, vec2fT } from 'typeshade/core/ir'
 *
 *  // Callable now; the real fn() body is linked in later, at emit, by the host.
 *  export const warp = externFn('warp', { x: f32T, y: f32T, scale: f32T }, vec2fT)
 *  ```
 */
export function externFn<P extends ParamSpec, R extends ShaderType>(
  name: string,
  params: P,
  ret: R,
): ExternFn<P, R> {
  const paramList = Object.entries(params).map(([n, type]) => ({ name: n, type }));
  const call = makeCallFactory(name, ret, paramList);
  const handle = (...args: NodeLike[]): Node<KeyOf<R>> => {
    const node = call(...args);
    (node.expr as { host?: true }).host = true;
    return node;
  };
  const decl: ExternFnDecl = { kind: 'function', name, params: paramList, ret };
  return Object.assign(handle, { decl }) as unknown as ExternFn<P, R>;
}

/** The pair `externVar` returns: the read node, and the declaration to hand `module()`. */
export interface ExternVarHandle<K extends string> {
  readonly node: ReadonlyNode<K>;
  readonly decl: ExternVarDecl;
}

/** Declare a host-provided global: the variable counterpart of {@link externFn}.
 *
 *  A host prelude may hand a shader values such as a view matrix or a frame time as
 *  loose globals the module does not declare. `externVar` declares such a value abstractly.
 *  It emits nothing on either backend; what it provides is everything around the reference:
 *  type checking at each use site, a name that survives {@link mangle}, and an entry in
 *  `reflect().requires` (and in a fragment's `requires`) so a host can check the module's
 *  expectations against what its prelude provides.
 *
 *  `spelling` maps the logical name onto each target, and wins over the default: without it, a
 *  target that reserves or predeclares `name` writes `name_`. When another host exposes the same
 *  value differently, as a WGSL struct member or a bound uniform in place of a GLSL prelude
 *  global, the change is confined to the spelling map.
 *
 *  Exported from `typeshade/core/ir`.
 *
 *  @param name - the logical symbol name, and the default spelling on both targets.
 *  @param type - its shader type, for checking every read.
 *  @param opts - per-target `spelling`, and an advisory `stage`.
 *  @returns an {@link ExternVarHandle}: `.node` reads the value, `.decl` goes into
 *    `module({ externs })`.
 *
 *  @example
 *  ```ts
 *  import { mat4fT } from 'typeshade'
 *  import { externVar } from 'typeshade/core/ir'
 *
 *  const uMatrix = externVar('u_matrix', mat4fT, { stage: 'vertex' })
 *  const clip = uMatrix.node.mul(worldPos) // type-checked; emits `u_matrix * …`
 *  ```
 */
export function externVar<T extends ShaderType>(
  name: string,
  type: T,
  opts?: { spelling?: { wgsl?: string; glsl?: string }; stage?: ExternVarDecl['stage'] },
): ExternVarHandle<KeyOf<T>> {
  return {
    node: externRef(name, type),
    decl: {
      name,
      type,
      ...(opts?.spelling ? { spelling: opts.spelling } : {}),
      ...(opts?.stage ? { stage: opts.stage } : {}),
    },
  };
}
