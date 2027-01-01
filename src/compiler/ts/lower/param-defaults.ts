// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, ParameterDeclaration } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { absentOf, optionalInner, type StructLookup } from '../optional.js';
import type { ElasticShape } from './omitted-arguments.js';

type Slot =
  | { readonly node: Expression; expr?: Expr }
  | { readonly absent: ShaderType }
  | { readonly unsupported: Expression };

const DEFAULTS = new WeakMap<FuncDecl, (Slot | undefined)[]>();

export function recordParamDefaults(
  stub: FuncDecl,
  parameters: readonly ParameterDeclaration[],
  offset = 0,
  absentOnly = false,
): void {
  let slots: (Slot | undefined)[] | undefined;
  for (const [i, p] of parameters.entries()) {
    const type = stub.params[offset + i]?.type;
    if (p.initializer && !absentOnly) {
      slots ??= new Array<Slot | undefined>(stub.params.length).fill(undefined);
      slots[offset + i] = { node: p.initializer };
    } else if (p.questionToken && !p.initializer && type !== undefined && optionalInner(type)) {
      slots ??= new Array<Slot | undefined>(stub.params.length).fill(undefined);
      slots[offset + i] = { absent: type };
    }
  }
  if (slots) DEFAULTS.set(stub, slots);
}

type Written = readonly (ParameterDeclaration | undefined)[];

const WRITTEN = new WeakMap<FuncDecl, Written>();

export function recordParameters(stub: FuncDecl, written: Written): void {
  WRITTEN.set(stub, written);
}

export const parametersOf = (stub: FuncDecl, own: Written): Written => WRITTEN.get(stub) ?? own;

export function recordOmittable(stub: FuncDecl, omittable: readonly boolean[]): void {
  const slots = new Array<Slot | undefined>(stub.params.length).fill(undefined);
  for (const [i, { type }] of stub.params.entries())
    if (omittable[i] === true && optionalInner(type)) slots[i] = { absent: type };
  DEFAULTS.set(stub, slots);
}

const CALLED = new WeakMap<FuncDecl, ElasticShape>();

export function recordCalledShape(stub: FuncDecl, shape: ElasticShape): void {
  CALLED.set(stub, shape);
}

export const calledShapeOf = (stub: FuncDecl): ElasticShape | undefined => CALLED.get(stub);

export function shareParamDefaults(from: FuncDecl, to: FuncDecl): void {
  const slots = DEFAULTS.get(from);
  if (slots) DEFAULTS.set(to, slots);
}

export function takeAbsentAt(stub: FuncDecl, indexes: readonly number[]): void {
  const slots = [...(DEFAULTS.get(stub) ?? new Array<Slot | undefined>(stub.params.length))];
  for (const i of indexes) slots[i] = { absent: stub.params[i]!.type };
  DEFAULTS.set(stub, slots);
}

const NEEDED = new WeakMap<FuncDecl, ReadonlyMap<number, string>>();

export function refuseAbsentAt(stub: FuncDecl, sentences: ReadonlyMap<number, string>): void {
  NEEDED.set(stub, sentences);
}

export const absentRefusalOf = (stub: FuncDecl, i: number): string | undefined =>
  NEEDED.get(stub)?.get(i);

export function defaultNodeOf(stub: FuncDecl, i: number): Expression | 'absent' | undefined {
  const slot = DEFAULTS.get(stub)?.[i];
  if (slot === undefined) return undefined;
  if ('absent' in slot) return 'absent';
  return 'node' in slot ? slot.node : slot.unsupported;
}

export function shiftParamDefaults(stub: FuncDecl, by: number): void {
  const slots = DEFAULTS.get(stub);
  if (slots) DEFAULTS.set(stub, [...new Array<Slot | undefined>(by).fill(undefined), ...slots]);
}

export function hasParamDefaults(stub: FuncDecl): boolean {
  return DEFAULTS.has(stub);
}

export function paramDefaultNodes(stub: FuncDecl): readonly (readonly [number, Expression])[] {
  const slots = DEFAULTS.get(stub);
  if (!slots) return [];
  const out: (readonly [number, Expression])[] = [];
  for (const [i, slot] of slots.entries())
    if (slot && 'node' in slot && slot.expr === undefined) out.push([i, slot.node]);
  return out;
}

export function setParamDefault(stub: FuncDecl, i: number, expr: Expr): void {
  const slot = DEFAULTS.get(stub)?.[i];
  if (slot && 'node' in slot) slot.expr = expr;
}

export function declaresParamDefault(stub: FuncDecl, i: number): boolean {
  return DEFAULTS.get(stub)?.[i] !== undefined;
}

export function paramDefault(stub: FuncDecl, i: number, structs: StructLookup): Expr | undefined {
  const slot = DEFAULTS.get(stub)?.[i];
  if (slot === undefined) return undefined;
  if ('absent' in slot) return absentOf(slot.absent, optionalInner(slot.absent)!, structs);
  return 'unsupported' in slot || slot.expr === undefined ? undefined : ownCopy(slot.expr);
}

// Why: a sequencing pass reads one Expr object as one evaluation, and each filled call evaluates its own.
function ownCopy(e: Expr, copies = new Map<Expr, Expr>()): Expr {
  let copy = copies.get(e);
  if (copy === undefined) {
    let changed = false;
    const mapped = mapChildren(e, (c) => {
      const next = ownCopy(c, copies);
      changed ||= next !== c;
      return next;
    });
    copy = changed || e.op === 'call' ? mapped : e;
    copies.set(e, copy);
  }
  return copy;
}

export const loweredDefaults = (stub: FuncDecl): readonly Expr[] =>
  (DEFAULTS.get(stub) ?? []).flatMap((slot) =>
    slot !== undefined && 'node' in slot && slot.expr !== undefined ? [slot.expr] : [],
  );

export function isOptionalParam(stub: FuncDecl, i: number): boolean {
  const slot = DEFAULTS.get(stub)?.[i];
  return slot !== undefined && 'absent' in slot;
}

const FILLED = new WeakMap<FuncDecl, { readonly to: string; readonly node: Node }[]>();

export function noteFilledCall(owner: FuncDecl, to: string, node: Node): void {
  const prior = FILLED.get(owner);
  if (prior) prior.push({ to, node });
  else FILLED.set(owner, [{ to, node }]);
}

export function filledCallsOf(
  owner: FuncDecl,
): readonly { readonly to: string; readonly node: Node }[] {
  return FILLED.get(owner) ?? [];
}

export function requiredParamCount(stub: FuncDecl, leading = 0): number {
  const slots = DEFAULTS.get(stub);
  if (!slots) return stub.params.length - leading;
  let n = stub.params.length;
  const filled = (slot: Slot | undefined): boolean =>
    slot !== undefined && ('absent' in slot || ('node' in slot && slot.expr !== undefined));
  while (n > leading && filled(slots[n - 1])) n--;
  return n - leading;
}

const LOCAL = new WeakSet<FuncDecl>();

export function markLocalDefaults(stub: FuncDecl): void {
  LOCAL.add(stub);
}

export function isLocalDefaults(stub: FuncDecl): boolean {
  return LOCAL.has(stub);
}

export function deferUnsupportedDefault(stub: FuncDecl, i: number): void {
  const slot = DEFAULTS.get(stub)?.[i];
  if (slot && 'node' in slot) DEFAULTS.get(stub)![i] = { unsupported: slot.node };
}

export function unsupportedDefaultOf(stub: FuncDecl, i: number): Expression | undefined {
  const slot = DEFAULTS.get(stub)?.[i];
  return slot && 'unsupported' in slot ? slot.unsupported : undefined;
}
