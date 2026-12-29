import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
declare const list: storage<array<u32>>;
declare const points: storage<array<vec4>>;
declare const out: storage<array<f32>, "read_write">;

function pointAt(i: u32): vec3 {
  return points[i].xyz;
}

@compute([64, 1, 1])
export function main(lid: builtin<"local_invocation_index">): void {
  const l = list[lid];
  const i = l & 255;
  const c = pointAt(i);
  const g = vec4(c, 1.) * 2.;
  out[lid] = abs(g.x);
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    callbackParameter: {
      source: `"use typeshade";
declare const src: texture_2d<f32>;

class Mean<T extends f32 | vec3> {
  sum: T;
  constructor(first: T, weight: f32) { this.sum = first * weight; }
}

function last<V extends vec3 | vec4>(count: i32, start: V, point: (i: i32) => V): V {
  let v = start;
  for (let i = 0; i < count; i++) { v = point(i); }
  return v;
}

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
  const q = vec2i(p.xy);
  const a = last(16, vec3(1.), (i) => textureLoad(src, q + vec2i(i & 3, i >> 2), 0).rgb);
  const b = last(16, vec4(1.), (i) => textureLoad(src, q + vec2i(i & 3, i >> 2), 0));
  return vec4(new Mean<vec3>(a, 1.).sum, new Mean<f32>(b.w, 1.).sum);
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    shiftCount: {
      source: `"use typeshade";
declare const pages: storage<array<u32>>;
declare const out: storage<array<f32>, "read_write">;

function low(word: u32): f32 {
  return f32(word & 65535);
}

@compute([64, 1, 1])
export function main(gid: builtin<"global_invocation_id">): void {
  const w = pages[gid.x];
  const e = f32(u32(1) << (w & 255));
  const c = vec3(low(w)) * e;
  out[gid.x] = abs(c.y);
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    maxInPlaceOfAbs: {
      source: `"use typeshade";
declare const list: storage<array<u32>>;
declare const points: storage<array<vec4>>;
declare const out: storage<array<f32>, "read_write">;

function pointAt(i: u32): vec3 {
  return points[i].xyz;
}

@compute([64, 1, 1])
export function main(lid: builtin<"local_invocation_index">): void {
  const l = list[lid];
  const i = l & 255;
  const c = pointAt(i);
  const g = vec4(c, 1.) * 2.;
  out[lid] = max(g.x, 0.);
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    writtenFactor: {
      source: `"use typeshade";
declare const pages: storage<array<u32>>;
declare const out: storage<array<f32>, "read_write">;

function low(word: u32): f32 {
  return f32(word & 65535);
}

@compute([64, 1, 1])
export function main(gid: builtin<"global_invocation_id">): void {
  const w = pages[gid.x];
  const e: f32 = f32(u32(1) << (w & 255));
  const c = vec3(low(w)) * e;
  out[gid.x] = abs(c.y);
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    writtenCallbackResult: {
      source: `"use typeshade";
declare const src: texture_2d<f32>;

class Mean<T extends f32 | vec3> {
  sum: T;
  constructor(first: T, weight: f32) { this.sum = first * weight; }
}

function last<V extends vec3 | vec4>(count: i32, start: V, point: (i: i32) => V): V {
  let v = start;
  for (let i = 0; i < count; i++) { v = point(i); }
  return v;
}

@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
  const q = vec2i(p.xy);
  const a = last(16, vec3(1.), (i) => textureLoad(src, q + vec2i(i & 3, i >> 2), 0).rgb);
  const b: vec4 = last(16, vec4(1.), (i) => textureLoad(src, q + vec2i(i & 3, i >> 2), 0));
  return vec4(new Mean<vec3>(a, 1.).sum, new Mean<f32>(b.w, 1.).sum);
}
`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
