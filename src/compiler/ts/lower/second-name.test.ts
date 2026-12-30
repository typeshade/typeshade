// Verifies: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { engineRuns, typescriptValue } from '../../../testing/typescript-value.js';

const HEAD = `"use typeshade";
class C { v: f32; constructor(v: f32) { this.v = v; } }
type FC = f32 | C;
function rc(u: FC): f32 { return typeof u === 'number' ? u : u.v + 20.; }
function me(u: FC): FC { return u; }
`;
const READ = 'return rc(c) + 100. * rc(w);';
const program = (body: string): string => `${HEAD}export function f(x: f32): f32 { ${body} }\n`;

function givesTheValueOfTypeScript(source: string): void {
  const { module } = bothTake(source).result;
  for (const x of [0.5, 2]) {
    const want = typescriptValue(source, 'f', [x]);
    for (const { value } of engineRuns(module!, 'f', [x])) expect(value).toBeCloseTo(want, 3);
  }
}

describe('a name of a union place that holds a number', () => {
  it.each([
    ['a const with the type', `let w: FC = x; const c: FC = w; w = 7.; ${READ}`],
    ['a let with the type', `let w: FC = x; let c: FC = w; w = 7.; ${READ}`],
    ['an object put there after', `let w: FC = x; const c: FC = w; w = new C(5.); ${READ}`],
    ['a stated type', `let w: FC = x; const c = w as FC; w = 7.; ${READ}`],
    ['a checked type', `let w: FC = x; const c: FC = w satisfies FC; w = 7.; ${READ}`],
    ['parentheses', `let w: FC = x; const c: FC = (w); w = 7.; ${READ}`],
    ['a name of the name', `let w: FC = x; const b: FC = w; const c: FC = b; w = 7.; ${READ}`],
    ['a function that gives it back', `let w: FC = x; const c: FC = me(w); w = 7.; ${READ}`],
    [
      'a function inside that reads the name',
      `let w: FC = x; const c: FC = w; const r = (): f32 => rc(c); w = 7.; return r();`,
    ],
    [
      'a test of the type',
      `let w: FC = new C(1.); if (x > 1.) { w = x; }
       if (typeof w === 'number') { const c: FC = w; w = 7.; ${READ} } return rc(w);`,
    ],
  ])('keeps the number: %s', (_, body) => {
    givesTheValueOfTypeScript(program(body));
  });

  it('is refused where the place holds an object, which has one identity', () => {
    bothRefuse(
      program(`let w: FC = new C(1.); const c: FC = w; w = 7.; ${READ}`),
      'TS8099',
      `"c" names "w", and this statement puts another object there while "c" is still used. ` +
        `That is not supported yet (change 0142, stage 2). Read what you need from "c" before ` +
        `this statement.`,
    );
  });
});
