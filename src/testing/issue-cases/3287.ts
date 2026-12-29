import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
class Box<T extends f32 | vec3> {
  item: T;
  constructor(item: T) { this.item = item; }
  get value(): T { return this.item; }
}
function boxed<T extends f32 | vec3>(a: T): T {
  const box = new Box<T>(a);
  return box.value;
}
export function f(a: f32): f32 { return boxed(a); }
export function g(a: vec3): vec3 { return boxed(a); }`,
      call: { fn: 'f', args: [3] },
      want: 3,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    withTheNamedRepair: {
      source: `"use typeshade";
class Box<T extends f32 | vec3> {
  item: T;
  constructor(item: T) { this.item = item; }
  get value(): T { return this.item; }
}
function boxed<T extends f32 | vec3>(a: T): T {
  const box = new Box<T>(a);
  return box.value;
}
export function f(a: f32): f32 { return boxed(a); }
export function g(a: vec3): vec3 { return boxed(a); }
type BoxF = Box<f32>;
type Box3 = Box<vec3>;`,
      call: { fn: 'f', args: [3] },
      want: 3,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
  },
} satisfies IssueCase;
