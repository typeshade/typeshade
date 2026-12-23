import type { Step } from './types.js';

export function drain<T>(g: Step<T>): T {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}
