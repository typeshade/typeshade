import type { Expr, ShaderType } from '../ir/index.js';
import { typeExtent } from '../cpu-runtime/element-write.js';
import { FIELD_IDX } from '../cpu-runtime/values.js';
import type { Helper } from './helper.js';

type IndexExpr = Extract<Expr, { op: 'index' }>;
type MemberExpr = Extract<Expr, { op: 'member' }>;

export interface PlaceSpeller {
  expr(e: Expr): string;
  temp(): string;
  helper(name: Helper): string;
  zero(t: ShaderType): string;
  pure(e: Expr): boolean;
  proves(e: IndexExpr): boolean;
}

interface Settled<E extends Expr> {
  readonly pre: readonly string[];
  readonly place: E;
}

const isMatrix = (e: Expr): boolean => e.type.kind === 'mat';
const isIdentifier = (js: string): boolean => /^[\w$]+$/.test(js);
const holdsList = (t: ShaderType): boolean => t.kind !== 'struct';
const isHeldName = (e: Expr): boolean =>
  e.op === 'lit' || e.op === 'constref' || e.op === 'varref' || e.op === 'param';

export const memberKey = (e: MemberExpr): string =>
  holdsList(e.base.type) ? String(FIELD_IDX[e.field] ?? -1) : JSON.stringify(e.field);

export const sequence = (parts: readonly string[]): string =>
  parts.length === 1 ? parts[0]! : `(${parts.join(', ')})`;

function typeTests(i: string, e: IndexExpr): string[] {
  const unsigned = e.idx.type.kind === 'scalar' && e.idx.type.scalar === 'u32';
  const extent = typeExtent(e.base.type);
  return [
    ...(unsigned ? [] : [`${i} >= 0`]),
    ...(extent === undefined ? [] : [`${i} < ${extent}`]),
  ];
}

const isWholeConstant = (list: Expr): boolean =>
  list.op === 'constref' && typeExtent(list.type) !== undefined;

const insideTest = (list: string, i: string, e: IndexExpr): string =>
  [...typeTests(i, e), ...(isWholeConstant(e.base) ? [] : [`${i} < ${list}.length`])].join(' && ');

export function mayBeOutside(e: Expr, w: PlaceSpeller): boolean {
  for (let x = e; x.op === 'member' || x.op === 'index'; x = x.base)
    if (x.op === 'index' && !isMatrix(x.base) && !w.proves(x)) return true;
  return false;
}

export function clampedElement(e: IndexExpr, w: PlaceSpeller): string {
  const pre: string[] = [];
  const hold = (js: string, always = false): string => {
    if (!always && (isIdentifier(js) || /^\d+$/.test(js))) return js;
    const t = w.temp();
    pre.push(`${t} = ${js}`);
    return t;
  };
  const list = hold(w.expr(e.base), !w.pure(e.idx));
  const i = hold(w.expr(e.idx));
  if (typeExtent(e.base.type) === undefined) {
    const other = `${w.helper('elementAt')}(${list}, ${i}, undefined, () => ${zeroValue(e.type, w)})`;
    return `(${[...pre, `${list}[${i}] ?? ${other}`].join(', ')})`;
  }
  const test = insideTest(list, i, e);
  return `(${[...pre, `${test} ? ${list}[${i}] : ${outside(list, e, w)}`].join(', ')})`;
}

function outside(list: string, e: IndexExpr, w: PlaceSpeller): string {
  const extent = String(typeExtent(e.base.type));
  return `${w.helper('outsideElement')}(${list}, ${extent}, () => ${zeroValue(e.type, w)})`;
}

const zeroValue = (t: ShaderType, w: PlaceSpeller): string => `(${w.zero(t)})`;

export function settled<E extends Expr>(e: E, w: PlaceSpeller, holdNames: boolean): Settled<E> {
  const pre: string[] = [];
  const isSteady = w.pure(e);
  const walk = (x: Expr): Expr => {
    if (x.op === 'member') return { ...x, base: walk(x.base) };
    if (x.op !== 'index') return x;
    const base = walk(x.base);
    const proven = !isMatrix(x.base) && w.proves(x) && isSteady;
    if (x.idx.op === 'lit' || proven || (isHeldName(x.idx) && !holdNames && isSteady))
      return { ...x, base };
    const t = w.temp();
    pre.push(`${t} = ${w.expr(x.idx)}`);
    return { ...x, base, idx: { op: 'varref', type: x.idx.type, name: t } };
  };
  return { place: walk(e) as E, pre };
}

function reached(e: Expr, w: PlaceSpeller): string {
  if (!mayBeOutside(e, w) || (e.op !== 'member' && e.op !== 'index')) return w.expr(e);
  if (e.op === 'index' && e.base.type.kind === 'mat')
    return `${w.helper('matColumn')}(${scratchBase(e.base, w)}, ${w.expr(e.idx)}, ${e.base.type.rows})`;
  if (e.op === 'member' && holdsList(e.base.type) && e.field.length > 1) return w.expr(e);
  const base = reached(e.base, w);
  if (e.op === 'member') return `(${base})?.[${memberKey(e)}]`;
  const i = w.expr(e.idx);
  const step = `(${base})?.[${i}]`;
  if (typeExtent(e.base.type) === undefined || w.proves(e)) return step;
  return `(${typeTests(i, e).join(' && ')} ? ${step} : undefined)`;
}

function scratchBase(base: Expr, w: PlaceSpeller): string {
  if (!mayBeOutside(base, w)) return w.expr(base);
  return `(${reached(base, w)} ?? ${w.helper('clone')}(${w.expr(base)}))`;
}

export function assignElement(
  target: IndexExpr,
  value: string,
  valueIsPure: boolean,
  w: PlaceSpeller,
): string {
  const { pre, place } = settled(target, w, !valueIsPure);
  const base = reached(place.base, w);
  const isSteady = valueIsPure && w.pure(target.idx);
  const list = isIdentifier(base) && isSteady ? base : w.temp();
  const found = list === base ? [] : [`${list} = ${base}`];
  const steps = isIdentifier(base) ? [...found, ...pre] : [...pre, ...found];
  let stored = value;
  if (!valueIsPure) {
    stored = w.temp();
    steps.push(`${stored} = ${value}`);
  }
  const reachable = mayBeOutside(place.base, w) ? `${list} !== undefined && ` : '';
  const test = w.proves(place) ? '' : `${insideTest(list, w.expr(place.idx), place)} && `;
  return sequence([...steps, `${reachable}${test}(${list}[${w.expr(place.idx)}] = ${stored})`]);
}

export function assignMember(target: MemberExpr, value: string, w: PlaceSpeller): string {
  const { pre, place } = settled(target, w, false);
  const scratch = holdsList(place.base.type) ? '[]' : '{}';
  return sequence([
    ...pre,
    `(${reached(place.base, w)} ?? ${scratch})[${memberKey(place)}] = ${value}`,
  ]);
}

export function atomicBase(
  loc: IndexExpr | MemberExpr,
  w: PlaceSpeller,
): { readonly base: string; readonly key: string } {
  const { pre, place } = settled(loc, w, false);
  return {
    base: sequence([...pre, scratchBase(place.base, w)]),
    key: place.op === 'member' ? memberKey(place) : w.expr(place.idx),
  };
}

export function matrixOf(m: Expr, w: PlaceSpeller): string {
  const { pre, place } = settled(m, w, false);
  return sequence([...pre, reached(place, w)]);
}

export interface HeldPlace {
  readonly read: string;
  readonly write: string;
}

export function heldPlace(a: IndexExpr | MemberExpr, w: PlaceSpeller): HeldPlace {
  const { pre, place } = settled(a, w, true);
  const list = w.temp();
  const steps = [...pre, `${list} = ${scratchBase(place.base, w)}`];
  if (place.op === 'member') {
    const at = `${list}[${memberKey(place)}]`;
    return { read: sequence([...steps, at]), write: `${at} = %VALUE%` };
  }
  const i = w.expr(place.idx);
  if (place.base.type.kind === 'mat') {
    const { rows } = place.base.type;
    return {
      read: sequence([...steps, `${w.helper('matColumn')}(${list}, ${i}, ${rows})`]),
      write: `${w.helper('setMatColumn')}(${list}, ${i}, ${rows}, %VALUE%)`,
    };
  }
  const at = `${list}[${i}]`;
  if (w.proves(place)) return { read: sequence([...steps, at]), write: `${at} = %VALUE%` };
  const test = insideTest(list, i, place);
  const copy = `${w.helper('clone')}(${outside(list, place, w)})`;
  return {
    read: `(${[...steps, `${test} ? ${at} : ${copy}`].join(', ')})`,
    write: `${test} && (${at} = %VALUE%)`,
  };
}
