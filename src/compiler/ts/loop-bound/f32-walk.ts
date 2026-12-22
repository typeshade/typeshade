import type { CmpOp } from '../../../core/ir/nodes.js';
import { cmpHolds } from './counted-for.js';
import type { Step } from './step.js';

const MAX_TURNS = 131072;
const SMALLEST_NORMAL = 2 ** -126;

export interface F32Stall {
  readonly at: number;
  readonly back?: number;
}

export function f32Stall(
  start: number,
  cop: CmpOp,
  bound: number,
  step: Step,
): F32Stall | undefined {
  const by = Math.fround(step.by);
  const end = Math.fround(bound);
  let value = Math.fround(start);
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (!cmpHolds(cop, value, end)) return undefined;
    const next = advance(value, step.op, by);
    if (next === value) return holdsWhenFlushed(cop, value, end) ? { at: value } : undefined;
    const returns = step.op !== 'add' && advance(next, step.op, by) === value;
    if (returns && cmpHolds(cop, next, end)) {
      return holdsWhenFlushed(cop, value, end) && holdsWhenFlushed(cop, next, end)
        ? { at: value, back: next }
        : undefined;
    }
    value = step.op === 'add' ? leapInBinade(value, next, by, end) : next;
  }
  return undefined;
}

const flushed = (value: number): number => (Math.abs(value) < SMALLEST_NORMAL ? 0 : value);

const holdsWhenFlushed = (cop: CmpOp, value: number, end: number): boolean =>
  [value, flushed(value)].every((v) => [end, flushed(end)].every((e) => cmpHolds(cop, v, e)));

function advance(value: number, op: Step['op'], by: number): number {
  if (op === 'add') return Math.fround(value + by);
  return Math.fround(op === 'mul' ? value * by : value / by);
}

function leapInBinade(value: number, next: number, by: number, end: number): number {
  const stride = next - value;
  if (advance(next, 'add', by) - next !== stride) return next;
  const floor = binadeFloor(next);
  const edge = next > 0 === stride > 0 ? 2 * floor : floor;
  const toEdge = Math.floor((edge - next) / stride);
  const toEnd = Math.ceil((end - next) / stride);
  const trips = (toEnd >= 0 ? Math.min(toEdge, toEnd) : toEdge) - 1;
  return trips > 0 ? next + trips * stride : next;
}

function binadeFloor(value: number): number {
  const bits = new DataView(new ArrayBuffer(4));
  bits.setFloat32(0, value);
  bits.setUint32(0, bits.getUint32(0) & 0xff800000);
  return bits.getFloat32(0);
}
