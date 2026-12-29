import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    storeToU32Parameter: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  vi = c;
  return f32(c << 31);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    sumWithU32Parameter: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  let x = c + vi;
  return f32(c << 31);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    selectWithU32Parameter: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  let x = select(c, vi, vi < 3);
  return f32(c << 31);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    storeToI32Parameter: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  ii = c;
  return f32(c*1000000000);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: 8999999488,
      now: { value: [410065408] },
      wantByReading:
        'TypeScript gives 9000000000 and the return is f32, which rounds it to 8999999488.',
    },
    bitNotOfSum: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  let t = 5;
  let x = ~(c + t);
  return f32(c*1000000000);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: 8999999488,
      now: { value: [410065408] },
      wantByReading:
        'TypeScript gives 9000000000 and the return is f32, which rounds it to 8999999488.',
    },
    storeToU32Copy: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  let x = vi;
  x = c;
  return f32(c << 31);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    conditionalWithU32Parameter: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  let x = vi < 3 ? c : vi;
  return f32(c << 31);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: { refused: ['typeshade TS8003'] },
    },
    storeThroughSecondNumber: {
      source: `"use typeshade";
export function t(ii: i32, vi: u32, f: f32): f32 {
  let c = 9;
  let t = 5;
  t = c;
  ii = t;
  return f32(c*1000000000);
}`,
      call: { fn: 't', args: [-3, 7, 2.5] },
      want: 8999999488,
      now: { value: [410065408] },
      wantByReading:
        'TypeScript gives 9000000000 and the return is f32, which rounds it to 8999999488.',
    },
  },
} satisfies IssueCase;
