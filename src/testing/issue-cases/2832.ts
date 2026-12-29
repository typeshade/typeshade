import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    reported: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32): u32 { let g = 1 << 30; for (let k = 0; k < ii; k++) { g = g + k * 1073741825; } return u32(g); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    signedConversion: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32): i32 { let g = 1 << 30; for (let k = 0; k < ii; k++) { g = g + k * 1073741825; } return i32(g); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    typedStep: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32): u32 { let g: u32 = 0; for (let k = 0; k < ii; k++) { g = g + vi; } return u32(g); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    parameterStep: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32): i32 { let s: i32 = 1; for (let k = 0; k < ii; k++) { s = s + ii; } return i32(s); }
`,
      want: { refused: ['typeshade TS8003'] },
      now: { compiler: [], editor: [] },
    },
    netStepOne: {
      source: `"use typeshade";
export function t(ii: i32): u32 { let g = 1 << 30; for (let k = 0; k < ii; k++) { g = g + 1073741825; g = g - 1073741824; } return u32(g); }
`,
      call: { fn: 't', args: [4] },
      want: 1073741828,
      now: { compiler: ['typeshade TS8003'], editor: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
