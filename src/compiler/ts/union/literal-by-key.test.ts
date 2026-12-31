// Verifies: Rule 7.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import { takesAsTypeScript } from '../../../testing/typescript-value.js';

const DECLARED = `"use typeshade";
interface A { kind: "a"; v: f32; w?: f32 }
interface B { kind: "b"; v: f32 }
interface C { kind: "c"; size: f32 }
type K = A | B | C;
function area(k: K): f32 {
  if (k.kind === "a") { return k.v + (k.w ?? 100.); }
  if (k.kind === "b") { return k.v * 10.; }
  return k.size;
}
`;

const program = (body: string): string => `${DECLARED}export function f(x: f32): f32 { ${body} }\n`;

describe('an object literal is the member of the union whose key it holds', () => {
  it.each([
    ['an argument', 'return area({ kind: "b", v: x });', 30],
    ['the key after the other fields', 'return area({ v: x, kind: "b" });', 30],
    ['an optional field left out', 'return area({ kind: "a", v: x });', 103],
    ['an optional field written', 'return area({ kind: "a", v: x, w: 1. });', 4],
    ['a member with other fields', 'return area({ kind: "c", size: x });', 3],
    ['a shorthand field', 'const v = x; return area({ kind: "b", v });', 30],
    ['a declared local', 'const k: K = { kind: "b", v: x }; return area(k);', 30],
    [
      'a new value for a local',
      'let k: K = { kind: "a", v: x }; k = { kind: "b", v: x }; return area(k);',
      30,
    ],
    [
      'the two arms of a choice',
      'return area(x > 1. ? { kind: "b", v: x } : { kind: "a", v: x });',
      30,
    ],
    ['a key as const', 'return area({ kind: "b" as const, v: x });', 30],
    ['a key in a template', 'return area({ kind: `b`, v: x });', 30],
    ['a name of one key', 'const q: "b" = "b"; return area({ kind: q, v: x });', 30],
  ])('%s', (_, body, want) => {
    takesAsTypeScript(program(body), 'f', [3], want);
  });

  it('the result of a function and the elements of a list', () => {
    takesAsTypeScript(
      `${DECLARED}function mk(x: f32): K { if (x > 1.) { return { kind: "b", v: x }; } return { kind: "a", v: x }; }
export function f(x: f32): f32 { return area(mk(x)); }`,
      'f',
      [3],
      30,
    );
    bothTake(
      program(
        'const ks: array<K, 2> = [{ kind: "a", v: x }, { kind: "b", v: x }]; return area(ks[0]) + area(ks[1]);',
      ),
    );
  });

  it('a key tells apart members whose fields have other types', () => {
    bothTake(`"use typeshade";
interface A { kind: "a"; v: f32 }
interface B { kind: "b"; v: vec2 }
function area(k: A | B): f32 { return k.kind === "a" ? k.v : k.v.x; }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(area({ kind: "a", v: uv.x }) + area({ kind: "b", v: uv }));
}`);
  });
});

describe('an object literal that can be more than one member names them', () => {
  const sentence = (members: string): string =>
    `typeshade TS8099: This object can be ${members}, and its fields do not say which. ` +
    `Say which one it is, as in "{ … } as A".`;

  it.each([
    [
      'no field tells them apart',
      `"use typeshade";
interface A { v: f32 }
interface B { v: f32 }
function area(k: A | B): f32 { return 1.; }
export function f(x: f32): f32 { return area({ v: x }); }`,
    ],
    [
      'the key can be either',
      `"use typeshade";
interface A { kind: "a"; v: f32 }
interface B { kind: "b"; v: f32 }
function area(k: A | B): f32 { return k.kind === "a" ? k.v : 1.; }
export function f(x: f32): f32 { const q: "a" | "b" = x > 1. ? "a" : "b"; return area({ kind: q, v: x }); }`,
    ],
  ])('%s', (_, source) => {
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([sentence('A or B')]);
    expect(halves.editor).toEqual([sentence('A or B')]);
  });
});
