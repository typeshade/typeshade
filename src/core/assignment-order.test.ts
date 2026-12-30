// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { steppedToEnd } from '../testing/stepped-run.js';
import { typescriptModule } from '../testing/typescript-value.js';
import { compileModuleJs } from './cpu-codegen.js';
import { compileModule } from './oracle.js';

const HEAD = `"use typeshade";
interface P { l: array<f32, 2>; w: f32; }
function ol(v: f32): f32 { console.log(v); return v; }
function at(v: f32): u32 { console.log(v); return u32(v); }
`;

describe('an assignment evaluates its place before its value', () => {
  it.each([
    ['an element', 'let l: array<f32, 2> = [0., 0.]; l[at(1.)] = ol(3.); return l[1];'],
    [
      'an element of a list in an object',
      'const p: P = { l: [0., 0.], w: 0. }; p.l[at(1.)] = ol(3.); return p.l[1];',
    ],
    [
      'an element of a list of lists',
      'const ps: array<P, 2> = [{ l: [0., 0.], w: 0. }, { l: [0., 0.], w: 0. }]; ps[at(1.)].l[at(0.)] = ol(3.); return ps[1].l[0];',
    ],
    ['a name', 'let r = 0.; r = ol(3.) + ol(4.); return r;'],
    [
      'an element, with an operator',
      'let l: array<f32, 2> = [1., 2.]; l[at(1.)] += ol(3.); return l[1];',
    ],
  ])('%s', (_, body) => {
    const source = `${HEAD}export function f(): f32 { ${body} }\n`;
    const { result } = bothTake(source);
    const logged = (run: (log: (v: unknown) => void) => unknown): unknown => {
      const logs: unknown[] = [];
      return [run((v) => logs.push(v)), logs];
    };
    const want = logged((log) =>
      (typescriptModule(source, { console: { log } }) as { f: () => number }).f(),
    );
    for (const engine of [compileModule, compileModuleJs])
      expect(
        logged((log) =>
          engine(result.module, { consoleSink: ({ args }) => args.forEach(log) }).fns['f']!(),
        ),
        engine.name,
      ).toEqual(want);
    expect(
      logged(
        (log) =>
          steppedToEnd(source, 'f', [], { consoleSink: ({ args }) => args.forEach(log) }).result,
      ),
    ).toEqual(want);
  });
});
