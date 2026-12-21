import { describe, expect, it } from 'bun:test';
import { compile } from './compiler/ts/compile.js';
import { inline } from './emit-prod.js';
import type { InlineDecision } from './core/passes/force-inline.js';

const SOURCE = `"use typeshade";
function twice(x: f32): f32 { return x + x; }
export function f(x: f32): f32 { return twice(x) + twice(x); }
`;

describe('inline options that are present with the value undefined read as absent', () => {
  const m = compile(SOURCE).module;
  const run = (opts?: Parameters<typeof inline>[0]): unknown => inline(opts).transformIR!(m);

  it('inline with maxGrowth and report undefined rewrites as inline with no options', () => {
    expect(run({ maxGrowth: undefined, report: undefined })).toEqual(run());
    expect(run()).not.toEqual(m);
  });

  it('a given report is still filled when maxGrowth is undefined', () => {
    const report: InlineDecision[] = [];
    run({ maxGrowth: undefined, report });
    expect(report).toEqual([]);
  });
});
