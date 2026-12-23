import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, mapChildren } from '../../ir/visit.js';
import { callArgAccess } from '../access.js';
import {
  SYNC_WRITE,
  calleeWritesOf,
  callWrites,
  exprHasEffect,
  fnReads,
  fnWrites,
  type FnReads,
  type FnWrites,
} from '../effects.js';
import { refsLocal, rootName } from '../opt/expr-utils/roots.js';

export type Rewrite = (e: Expr) => Expr;

export interface Effects {
  readonly writes: FnWrites;
  readonly reads: FnReads;
  readonly params: ReadonlyMap<string, FuncDecl['params']>;
  readonly atomics: readonly string[];
}

export const effectsOf = (m: ModuleDecl): Effects => ({
  writes: fnWrites(m),
  reads: fnReads(m),
  params: new Map(m.funcs.map((f) => [f.name, f.params])),
  atomics: [...m.bindings, ...(m.vars ?? [])]
    .filter((v) => holdsAtomic(v.type, m))
    .map((v) => v.name),
});

export function readsWhatIsWrittenBy(
  reader: Expr,
  writers: readonly Expr[],
  { writes, reads }: Effects,
): boolean {
  const written = new Set<string>();
  for (const expr of writers) calleeWritesOf({ s: 'call', expr }, writes, written);
  return refsLocal(reader, written, reads);
}

export function writesAPlace(e: Expr, { writes }: Effects): boolean {
  let found = false;
  eachExpr(e, (x) => {
    if (x.op !== 'call') return;
    for (const name of callWrites(x, writes)) if (name !== SYNC_WRITE) found = true;
  });
  return found;
}

export const mustPrecede = (earlier: Expr, later: readonly Expr[], effects: Effects): boolean =>
  exprHasEffect(earlier, effects.writes) || readsWhatIsWrittenBy(earlier, later, effects);

export function mapPlace(e: Expr, onOperand: Rewrite): Expr {
  if (e.op === 'member') return { ...e, base: mapPlace(e.base, onOperand) };
  if (e.op === 'index') return { ...e, base: mapPlace(e.base, onOperand), idx: onOperand(e.idx) };
  return rootName(e) === undefined ? onOperand(e) : e;
}

const VALUE_KINDS: ReadonlySet<ShaderType['kind']> = new Set([
  'scalar',
  'vec',
  'mat',
  'f64',
  'vec64',
]);

export function operandsOf(e: Expr, { params }: Effects): (onOperand: Rewrite) => Expr {
  const declared = e.op === 'call' ? (params.get(e.fn) ?? e.declRef?.params) : undefined;
  return (onOperand) => {
    const visit = (operand: Expr, at: number): Expr => {
      const isValue =
        VALUE_KINDS.has(operand.type.kind) &&
        declared?.[at]?.mode !== 'inout' &&
        (e.op !== 'call' || callArgAccess(e, at) === 'value');
      return isValue ? onOperand(operand) : mapPlace(operand, onOperand);
    };
    if (e.op === 'member' || e.op === 'index') return mapPlace(e, onOperand);
    let at = 0;
    return mapChildren(e, (operand) => visit(operand, at++));
  };
}

function holdsAtomic(t: ShaderType, m: ModuleDecl): boolean {
  if (t.kind === 'atomic') return true;
  if (t.kind === 'array') return holdsAtomic(t.elem, m);
  if (t.kind !== 'struct') return false;
  const fields = m.structs.find((s) => s.name === t.name)?.fields ?? [];
  return fields.some((f) => holdsAtomic(f.type, m));
}
