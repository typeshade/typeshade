import type { Expr, Stmt } from '../../core/ir/nodes.js';

export const UNORDERED: unique symbol = Symbol('unordered');

export interface Hoisted {
  readonly length: number;
  readonly [UNORDERED]: readonly Stmt[];
}

export const hoistedOf = (stmts: readonly Stmt[]): Hoisted => ({
  length: stmts.length,
  [UNORDERED]: stmts,
});

export const NO_HOISTED: Hoisted = hoistedOf([]);

export const joined = (first: Hoisted, then: readonly Stmt[]): Hoisted =>
  hoistedOf([...first[UNORDERED], ...then]);

type Arm = readonly [setup: Hoisted, value: Expr];

export function assignedByArms(target: Expr, cond: Expr, yes: Arm, no: Arm): Stmt {
  const body = ([setup, expr]: Arm): Stmt[] => [...setup[UNORDERED], { s: 'assign', target, expr }];
  return { s: 'if', arms: [{ cond, body: body(yes) }], elseBody: body(no) };
}

export function putBack(held: Hoisted, waiting: Stmt[]): void {
  waiting.push(...held[UNORDERED].filter((s) => !waiting.includes(s)));
}

const DROPPED: unique symbol = Symbol('dropped');

export const droppedBy = (e: Expr): readonly string[] =>
  (e as { readonly [DROPPED]?: readonly string[] })[DROPPED] ?? [];

export function afterDropped(call: Expr, dropped: readonly Expr[] = []): Expr {
  const names = dropped.flatMap((e) => (e.op === 'varref' ? [e.name] : []));
  return names.length === 0 ? call : Object.assign({ ...call }, { [DROPPED]: names });
}
