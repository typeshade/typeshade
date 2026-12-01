import type { ResidentArrayState } from '../resident.js';

export const states = new WeakMap<object, ResidentArrayState>();

export function residentState(v: unknown): ResidentArrayState | undefined {
  return typeof v === 'object' && v !== null ? states.get(v) : undefined;
}

export function adopt(handle: object, state: ResidentArrayState): void {
  states.set(handle, state);
}
