import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { FaceExport } from '../host-face-contracts.js';
import { authoredParamName } from '../lower/authored-param-name.js';
import { declaresParamDefault, isOptionalParam, paramDefault } from '../lower/param-defaults.js';
import { settledExpr } from '../settle-constants.js';

export interface FilledParam {
  readonly name: string;
  readonly decl: FuncDecl;
}

export interface HostFill {
  readonly optional: readonly FilledParam[];
  readonly gaps: readonly string[];
}

const CONSTANT_OPS = new Set([
  'lit',
  'constref',
  'binop',
  'unop',
  'compare',
  'logical',
  'select',
  'construct',
  'member',
]);

export const GAP_SENTENCE = (name: string): string =>
  `"${name}" has a default that reads a binding or calls a function, which a host call does not fill yet; pass it.`;

function constantDefault(f: FuncDecl, i: number): Expr | undefined {
  const expr = paramDefault(f, i, () => undefined);
  if (expr === undefined) return undefined;
  let constant = true;
  eachExpr(expr, (e) => {
    if (!CONSTANT_OPS.has(e.op)) constant = false;
  });
  return constant ? settledExpr(expr) : undefined;
}

function defaultFn(fn: string, name: string, type: ShaderType, expr: Expr): FuncDecl {
  return { name: `$default_${fn}_${name}`, params: [], ret: type, body: [{ s: 'return', expr }] };
}

export function fillOf(f: FuncDecl): HostFill | undefined {
  const gaps: string[] = [];
  const optional: FilledParam[] = [];
  let open = true;
  for (let i = f.params.length - 1; i >= 0; i--) {
    if (!declaresParamDefault(f, i) || isOptionalParam(f, i)) break;
    const p = f.params[i]!;
    const name = authoredParamName(p);
    const expr = constantDefault(f, i);
    if (expr === undefined) {
      open = false;
      gaps.unshift(name);
    } else if (open) optional.unshift({ name, decl: defaultFn(f.name, name, p.type, expr) });
  }
  return optional.length === 0 && gaps.length === 0 ? undefined : { optional, gaps };
}

export function defaultFns(exports: readonly FaceExport[]): FuncDecl[] {
  return exports.flatMap(
    (e) => ('fill' in e ? e.fill?.optional.map((o) => o.decl) : undefined) ?? [],
  );
}

export function withDefaults(
  funcs: readonly FuncDecl[],
  keep: ReadonlySet<string>,
  exports: readonly FaceExport[],
): FuncDecl[] {
  return [...funcs.filter((f) => keep.has(f.name)), ...defaultFns(exports)];
}

export function withFill<E extends { readonly kind: string }>(
  e: E,
  f: FuncDecl,
): E & { readonly fill?: HostFill } {
  const fill = fillOf(f);
  return fill === undefined ? e : { ...e, fill };
}
