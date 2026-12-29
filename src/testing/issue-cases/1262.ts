import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
const K = 64;
declare const out: storage<array<f32>, 'read_write'>;
@compute([K])
export function cs(gid: builtin<'global_invocation_id'>): void { out[gid.x] = 1.; }`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8037'], editor: ['typeshade TS8037'] },
    },
    typedConstant: {
      source: `"use typeshade";
const K: u32 = 64;
declare const out: storage<array<f32>, 'read_write'>;
@compute([K])
export function cs(gid: builtin<'global_invocation_id'>): void { out[gid.x] = 1.; }`,
      want: { refused: [] },
    },
  },
} satisfies IssueCase;
