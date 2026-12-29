import { describe, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';

const sentence = (name: string): string =>
  `This call hands "ss" to "${name}" twice, and "${name}" writes one of the two: one object under ` +
  `two names inside "${name}", which is not supported yet (change 0142, stage 2). Pass two ` +
  `variables, or give "${name}" one parameter for it.`;

const program = (choice: string, last: string): string => `"use typeshade";
class S { v: f32 = 0.; }
function RR(s: S, t: S, y: f32): f32 { return s.v * 10. + t.v + y; }
function RW(s: S, t: S, y: f32): f32 { t.v = t.v + s.v + y; return s.v - t.v; }
function WR(s: S, t: S, y: f32): f32 { s.v = t.v + s.v + y; return s.v - t.v; }
function wr(s: S): f32 { s.v = s.v + 1.; return s.v; }
export function f(x: f32): f32 {
  const ss: array<S, 2> = [new S(), new S()]; let i = 0;
  const oo = x > 0. ? ${choice}; return oo(ss[i], ss[i + 1], ${last}); }
`;

describe('TS8074 for a held call names the function that writes', () => {
  it.each([
    ['one of the two, beside an argument that writes', 'RR : RW', 'wr(ss[1])', ['RW']],
    ['both, beside an argument that writes', 'WR : RW', 'wr(ss[1])', ['RW', 'WR']],
    ['one of the two, beside a plain argument', 'RR : RW', '1.', ['RW']],
  ] as const)('%s', (_name, choice, last, names) => {
    bothRefuse(program(choice, last), 'TS8074', names.map(sentence));
  });
});
