import type { CmpOp } from '../../../core/ir/nodes.js';
import { cmpHolds } from './counted-for.js';
import type { Step } from './step.js';

const MAX_TURNS = 131072;
const SMALLEST_NORMAL_WORD = 2 ** -126;

export interface FloatFormat {
  readonly name: 'f32' | 'f64';
  readonly round: (value: number) => number;
  readonly binadeFloor: (value: number) => number;
}

export const F32: FloatFormat = {
  name: 'f32',
  round: Math.fround,
  binadeFloor: (value) => {
    const bits = new DataView(new ArrayBuffer(4));
    bits.setFloat32(0, value);
    bits.setUint32(0, bits.getUint32(0) & 0xff800000);
    return bits.getFloat32(0);
  },
};

export const F64: FloatFormat = {
  name: 'f64',
  round: (value) => value,
  binadeFloor: (value) => {
    const bits = new DataView(new ArrayBuffer(8));
    bits.setFloat64(0, value);
    bits.setUint32(0, bits.getUint32(0) & 0xfff00000);
    bits.setUint32(4, 0);
    return bits.getFloat64(0);
  },
};

export interface FloatStall {
  readonly at: number;
  readonly back?: number;
}

export function floatWalk(
  start: number,
  cop: CmpOp,
  bound: number,
  step: Step,
  format: FloatFormat,
): FloatStall | number | undefined {
  const by = format.round(step.by);
  const end = format.round(bound);
  let value = format.round(start);
  let trips = 0;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (!cmpHolds(cop, value, end)) return trips;
    const next = advance(value, step.op, by, format);
    if (next === value || Object.is(next, value))
      return holdsWhenFlushed(cop, value, end) ? { at: value } : undefined;
    const returns = step.op !== 'add' && advance(next, step.op, by, format) === value;
    if (returns && cmpHolds(cop, next, end)) {
      return holdsWhenFlushed(cop, value, end) && holdsWhenFlushed(cop, next, end)
        ? { at: value, back: next }
        : undefined;
    }
    const leaps = step.op === 'add' && cmpHolds(cop, next, end);
    const leap = leaps ? tripsInBinade(value, next, by, end, format) : 0;
    value = leap === 0 ? next : next + leap * (next - value);
    trips += 1 + leap;
  }
  return undefined;
}

const flushed = (value: number): number => (Math.abs(value) < SMALLEST_NORMAL_WORD ? 0 : value);

const holdsWhenFlushed = (cop: CmpOp, value: number, end: number): boolean =>
  [value, flushed(value)].every((v) => [end, flushed(end)].every((e) => cmpHolds(cop, v, e)));

function advance(value: number, op: Step['op'], by: number, format: FloatFormat): number {
  if (op === 'add') return format.round(value + by);
  return format.round(op === 'mul' ? value * by : value / by);
}

function tripsInBinade(
  value: number,
  next: number,
  by: number,
  end: number,
  format: FloatFormat,
): number {
  const stride = next - value;
  if (advance(next, 'add', by, format) - next !== stride) return 0;
  const floor = format.binadeFloor(next);
  const edge = next > 0 === stride > 0 ? 2 * floor : floor;
  const toEdge = Math.floor((edge - next) / stride);
  const toEnd = Math.ceil((end - next) / stride);
  return Math.max(0, (toEnd >= 0 ? Math.min(toEdge, toEnd) : toEdge) - 1);
}
