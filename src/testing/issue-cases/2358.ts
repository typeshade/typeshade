import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reduceInitialValue: {
      source: `"use typeshade";
export function f(x: u32): f32 {
  const list: array<u32, 3> = [x, 2, 4];
  const acc = list.reduce((a, w) => a | w, u32(0));
  return f32(acc);
}`,
      call: { fn: 'f', args: [1] },
      want: 7,
    },
    reduceOverUniformWords: {
      source: `"use typeshade";
class Words { list: array<vec4u, 3>; }
declare const words: uniform<Words>;
@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
  const acc = words.list.reduce((a, w) => a | w.x, u32(0));
  return vec4(f32(acc), 0., 0., 1.);
}`,
      want: { refused: [] },
    },
  },
} satisfies IssueCase;
