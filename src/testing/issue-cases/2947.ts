import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
const a = uniform<vec4>({ binding: 2147483647 });
declare const b: uniform<vec4>;

@fragment
export function fs(): location<0, vec4> { return a + b; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
    callForm: {
      source: `"use typeshade";
const a = uniform<vec4>({ binding: 2147483647 });
const b = uniform<vec4>();

@fragment
export function fs(): location<0, vec4> { return a + b; }
`,
      want: { refused: 'any' },
      now: { compiler: [], editor: [] },
    },
  },
} satisfies IssueCase;
