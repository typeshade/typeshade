import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    elementOfAGivenArray: {
      source: `"use typeshade";
class A { v: f32 = 1.; }
let n = 0.;
function read(a: A, i: f32): f32 { return a.v; }
function write(a: A): f32 { a.v = 8.; return 1.; }
function same(q: array<A, 2>): array<A, 2> { return q; }
export function f(): f32 { const q: array<A, 2> = [new A(), new A()]; return read(same(q)[0], write(q[0])); }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [1] },
    },
    givenElement: {
      source: `"use typeshade";
class A { v: f32 = 1.; }
let n = 0.;
function read(a: A, i: f32): f32 { return a.v; }
function write(a: A): f32 { a.v = 8.; return 1.; }
function at(q: array<A, 2>, i: i32): A { return q[i]; }
export function f(): f32 { const q: array<A, 2> = [new A(), new A()]; return read(at(q, 0), write(q[0])); }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [1] },
    },
    heldChoice: {
      source: `"use typeshade";
class A { v: f32 = 1.; }
let n = 0.;
function read(a: A, i: f32): f32 { return a.v; }
function write(a: A): f32 { a.v = 8.; return 1.; }
function same(a: A): A { return a; }
function also(a: A): A { return a; }
export function f(): f32 { const a = new A(); let g: (a: A) => A = same; if (n > 3.) { g = also; } return read(g(a), write(a)); }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [1] },
    },
    optionalElement: {
      source: `"use typeshade";
class A { v: f32 = 1.; }
let n = 0.;
function read(a: A, i: f32): f32 { return a.v; }
function write(a: A): f32 { a.v = 8.; return 1.; }
function maybe(q: array<A, 2>): array<A, 2> | undefined { if (n > 4.) { return undefined; } return q; }
function readMaybe(a: A | undefined, i: f32): f32 { return a === undefined ? 0. : a.v; }
export function f(): f32 { const q: array<A, 2> = [new A(), new A()]; return readMaybe(maybe(q)?.[0], write(q[0])); }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  return vec4(f(), 0., 0., 1.);
}
`,
      call: { fn: 'f', args: [] },
      want: 8,
      now: { value: [1] },
    },
  },
} satisfies IssueCase;
