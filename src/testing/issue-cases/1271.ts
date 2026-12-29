import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
function m() { return 3; }
function q() { let k = 2; return m() * k; }
export function t(vi: u32, x: f32): f32 { return x * q() + f32(vi + m()); }`,
      call: { fn: 't', args: [1, 2] },
      want: 16,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
    twoLinks: {
      source: `"use typeshade";
function m() { return 3; }
function r() { let k = m(); return k; }
function q() { let j = 2; return r() * j; }
export function t(vi: u32, x: f32): f32 { return x * q() + f32(vi + m()); }`,
      call: { fn: 't', args: [1, 2] },
      want: 16,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
