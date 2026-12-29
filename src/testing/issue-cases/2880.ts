import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    derivedConst: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { const k = i - 2; s += k * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: -1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    integerResult: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += (i % 2) * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    bitResult: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += (i & 1) * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 1,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    absResult: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += abs(i - 2) * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 2,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
      wantByReading:
        'TypeScript has no WGSL abs here: by the issue the counter reads as the number it holds, which gives this sum.',
    },
    conditionalArm: {
      source: `"use typeshade";
export function t(c: i32): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += (c > 0 ? i : 0) * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [1] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    listElements: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { const a = [i, 1.5]; s += a[0] + a[1]; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 12,
      now: { compiler: ['typeshade TS8002'], editor: ['typeshade TS8002'] },
    },
    genericArgument: {
      source: `"use typeshade";
function id<T>(a: T, b: T): T { return a; }
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += id(i, 0.5); }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 6,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    unionParameter: {
      source: `"use typeshade";
function g(x: f32 | u32): f32 { return f32(x); }
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += g(i); }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 6,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    vectorUnionParameter: {
      source: `"use typeshade";
function g(x: f32 | vec2f): f32 { return 1.; }
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += g(i); }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    signResult: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += sign(i) * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 1.5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
      wantByReading:
        'TypeScript has no sign builtin here: by the issue the counter reads as the number it holds, which gives this sum.',
    },
    coalesced: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { const o: f32 | undefined = undefined; s += o ?? i; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 6,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    arrayConstructor: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { const a = array<f32, 2>(i, 1.); s += a[0] + a[1]; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 10,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
      wantByReading:
        'TypeScript has no array constructor: by the issue the counter reads as the number it holds, which gives this sum.',
    },
    nonNull: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += i! * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    floatBound: {
      source: `"use typeshade";
export function t(n: f32): f32 {
  let s = 0.;
  for (let i = 0; i < n; i++) { s += i * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [4] },
      want: 3,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    derivedLet: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { let t = 2; s += t * i; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 12,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    selectArm: {
      source: `"use typeshade";
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { const c = i > 1; s += select(0, i, c) * 0.5; }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 2.5,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    overloads: {
      source: `"use typeshade";
function g(x: f32): f32;
function g(x: vec2f): f32;
function g(x: f32 | vec2f): f32 { return 1.; }
export function t(): f32 {
  let s = 0.;
  for (let i = 0; i < 4; i++) { s += g(i); }
  return s;
}
`,
      call: { fn: 't', args: [] },
      want: 4,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
