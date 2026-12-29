import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    equals: {
      source: `"use typeshade";
export function f(a: mat2, b: mat2): bool { return a == b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    notEquals: {
      source: `"use typeshade";
export function f(a: mat2, b: mat2): bool { return a != b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    nonSquare: {
      source: `"use typeshade";
export function f(a: mat2x3, b: mat2x3): bool { return a == b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    nonSquareNotEquals: {
      source: `"use typeshade";
export function f(a: mat2x3, b: mat2x3): bool { return a != b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    strictEquals: {
      source: `"use typeshade";
export function f(a: mat2, b: mat2): bool { return a === b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    strictNotEquals: {
      source: `"use typeshade";
export function f(a: mat2, b: mat2): bool { return a !== b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    nonSquareStrictEquals: {
      source: `"use typeshade";
export function f(a: mat2x3, b: mat2x3): bool { return a === b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    nonSquareStrictNotEquals: {
      source: `"use typeshade";
export function f(a: mat2x3, b: mat2x3): bool { return a !== b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    mat3Equals: {
      source: `"use typeshade";
export function f(a: mat3, b: mat3): bool { return a == b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
    mat4NotEquals: {
      source: `"use typeshade";
export function f(a: mat4, b: mat4): bool { return a != b; }
`,
      want: { refused: ['typeshade TS8003'] },
    },
  },
} satisfies IssueCase;
