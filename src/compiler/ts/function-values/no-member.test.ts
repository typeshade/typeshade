import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { agreesWithTypeScript } from '../../../testing/typescript-value.js';

const DECLARED = `interface P { k: f32 }
interface N { p: P; q: array<f32, 2> }
class K { k: f32 = 1.; }
type U = { kind: 'a'; x: f32 } | { kind: 'b'; y: f32 };
type T1 = (a: f32) => f32;
let n = 0.;
function next(): f32 { n += 1.; return n; }
`;

const RESULTS: readonly (readonly [string, string])[] = [
  ['P', '.k'],
  ['N', '.p.k'],
  ['K', '.k'],
  ['U', ".kind == 'a' ? 1. : 2."],
  ['P | undefined', '?.k ?? 0.'],
  ['f32 | undefined', ' ?? 0.'],
  ['vec3', '.x'],
  ['mat2x2', '[0].x'],
  ['array<f32, 3>', '[1]'],
  ['array<P, 2>', '[1].k'],
  ['T1', '(1.)'],
  ['boolean', ' ? 1. : 2.'],
  ['i32', ' == 1 ? 1. : 2.'],
  ['f32', ''],
];

const BODIES: readonly (readonly [string, string])[] = [
  ['a statement', 'b.f(p);'],
  ['a statement whose argument is a choice', 'b.f(p.k > 0. ? p : { k: next() });'],
  ['a statement on a chosen holder', 'const h = p.k > 0. ? b.f : b.f; h(p);'],
  ['a returned call', 'return b.f(p);'],
  ['the body of an arrow function', 'const h = (): void => b.f(p); h();'],
  ['a statement of a loop', 'for (let i = 0; i < 3; i++) { b.f(p); }'],
];

describe('a call through a function type that no function of the program has', () => {
  it.each(RESULTS)('takes a result of type %s (#3536)', (type, use) => {
    agreesWithTypeScript(
      'return 1.;',
      `${DECLARED}type R = (i: f32) => ${type};
interface B { f: R }
function u(b: B): f32 { return (b.f(next()))${use}; }
`,
    );
  });

  it.each(BODIES)('takes a result of type void in %s (#3536)', (_, body) => {
    agreesWithTypeScript(
      'return 1.;',
      `${DECLARED}type V = (p: P) => void;
interface B { f: V }
function u(b: B, p: P): void { ${body} }
`,
    );
  });

  it('keeps the name of a function that the author wrote', () => {
    const { result } = bothTake(`"use typeshade";
interface B { f: () => void }
function no_function(): f32 { return 4.; }
function u(b: B): void { return b.f(); }
export function f(): f32 { return no_function(); }`);
    expect(result.wgsl).toContain('fn no_function() -> f32');
  });
});
