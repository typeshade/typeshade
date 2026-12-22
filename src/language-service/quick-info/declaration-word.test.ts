import { describe, expect, it } from 'bun:test';
import { LanguageSession } from '../session/language-session.js';
import { request } from '../session/request.js';
import { quickInfoAt } from './quick-info.js';

const URI = '/p/words.shade.ts';

const SOURCE = `"use typeshade";
export class Point {
  x: f32 = 0;
  get far(): f32 { return 1; }
  set far(v: f32) {}
  measure(m: f32): f32 { return this.x * m; }
}
export interface Light { power: f32 }
export type Pair<A extends f32 = f32> = { a: vec2; b: A };
export namespace Tone { export const X = 1; }
export enum Mode { Flat, Lit }
export const enum Dir { Up = 'u' }
export function twice<T extends f32>(x: T): T { return x; }
var legacy = 1;
let counter = 2;
const K = 0.5;
export { K as Exported };
export namespace Outer.Inner { export const Y = 1; }
export const Expr = class Named { v: f32 = 1; };
declare module "shaders" { export const m: f32; }
export function f(p: Point, l: Light, pr: Pair, a: f32): f32 {
  var inner = 1;
  let n = 2;
  const c = 3;
  function local(q: f32): f32 { return q; }
  const e = Mode.Lit;
  const s = new Point();
  using disposable = s;
  return p.far + p.measure(a) + p.x + l.power + pr.b + twice(a) + inner + n + c + local(a) + K + counter + legacy + s.x + Tone.X + Dir.Up.length;
}
`;

const WORDS: readonly (readonly [string, number, string])[] = [
  ['Point {', 0, 'class Point'],
  ['x: f32 = 0', 0, '(property) Point.x: f32'],
  ['far(): f32', 0, '(getter) Point.far: f32'],
  ['far(v', 0, '(setter) Point.far: f32'],
  ['measure(m', 0, '(method) Point.measure(m: f32): f32'],
  ['Light {', 0, 'interface Light'],
  ['Pair<A', 0, 'type Pair<A extends f32 = f32> = {\n    a: vec2;\n    b: A;\n}'],
  ['Tone {', 0, 'namespace Tone'],
  ['Mode {', 0, 'enum Mode'],
  ['Dir {', 0, 'const enum Dir'],
  ['Up =', 0, '(enum member) Dir.Up = "u"'],
  ['Lit;', 0, '(enum member) Mode.Lit = 1'],
  ['twice<T', 0, 'function twice<T extends f32>(x: T): T'],
  ['T extends', 0, '(type parameter) T in twice<T extends f32>(x: T): T'],
  ['legacy =', 0, 'var legacy: number'],
  ['counter =', 0, 'let counter: number'],
  ['K =', 0, 'const K: 0.5'],
  ['p: Point', 0, '(parameter) p: Point'],
  ['inner =', 0, '(local var) inner: number'],
  ['n = 2', 0, 'let n: number'],
  ['c = 3', 0, 'const c: 3'],
  ['local(q', 0, '(local function) local(q: f32): f32'],
  ['p.far', 2, '(property) Point.far: f32'],
  ['Tone.X', 5, 'const Tone.X: 1'],
  ['new Point', 4, 'constructor Point(): Point'],
  ['twice(a', 0, 'function twice<f32>(x: f32): f32'],
  ['Exported }', 0, '(alias) const Exported: 0.5\nexport Exported'],
  ['Outer.Inner', 0, 'namespace Outer'],
  ['Named {', 0, '(local class) Named'],
  ['"shaders"', 1, 'module "shaders"'],
  ['disposable =', 0, 'using disposable: Point'],
];

const readLines = (): Map<string, string | undefined> => {
  const session = new LanguageSession({});
  session.openDocument(URI, SOURCE, undefined);
  try {
    return request(session, (view) => {
      const sourceFile = view.sourceFile(URI)!;
      return new Map(
        WORDS.map(([needle, skip]) => [
          needle,
          quickInfoAt(view, sourceFile, SOURCE.lastIndexOf(needle) + skip)?.display,
        ]),
      );
    });
  } finally {
    session.closeDocument(URI);
  }
};

describe('the word a quick info line starts with', () => {
  const lines = readLines();

  it.each(WORDS)('reads %s as the line it was pinned to', (needle, _skip, expected) => {
    expect(lines.get(needle)).toBe(expected);
  });
});
