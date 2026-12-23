import type { Expr, FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { mapChildren } from '../../ir/visit.js';
import { callArgAccess } from '../access.js';
import {
  calleeWritesOf,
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
}

export const effectsOf = (m: ModuleDecl): Effects => ({
  writes: fnWrites(m),
  reads: fnReads(m),
  params: new Map(m.funcs.map((f) => [f.name, f.params])),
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
  'struct',
]);

const hasValue = (t: ShaderType): boolean =>
  VALUE_KINDS.has(t.kind) || (t.kind === 'array' && t.size !== undefined);

function mapOperands(e: Expr, onOperand: Rewrite, { params }: Effects): Expr {
  if (e.op === 'member' || e.op === 'index') return mapPlace(e, onOperand);
  if (e.op !== 'call') return mapChildren(e, onOperand);
  const declared = params.get(e.fn) ?? e.declRef?.params;
  return {
    ...e,
    args: e.args.map((arg, at) =>
      declared?.[at]?.mode !== 'inout' && callArgAccess(e, at) === 'value' && hasValue(arg.type)
        ? onOperand(arg)
        : mapPlace(arg, onOperand),
    ),
  };
}

export const operandsOf =
  (e: Expr, effects: Effects) =>
  (onOperand: Rewrite): Expr =>
    mapOperands(e, onOperand, effects);
