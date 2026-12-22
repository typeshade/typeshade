import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

function tokensOf(source: string): (marked: string) => string {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', source);
  const tokens = service.getSemanticTokens('a.shade.ts');
  return (marked) => {
    const [before, name, after] = marked.split('|') as [string, string, string];
    const at = source.indexOf(before + name + after);
    if (at < 0) throw new Error(`${marked} is not in the source`);
    const position = service.positionAt('a.shade.ts', at + before.length);
    const token = tokens.find(
      (t) => t.line === position.line && t.character === position.character,
    );
    expect(token?.length).toBe(name.length);
    return [token?.type, ...(token?.modifiers ?? [])].join(' ');
  };
}

const METHODS = `"use typeshade";
function twice(x: f32): f32 { return x * 2.; }
interface Moved { by(t: f32): vec3; }
class Ray implements Moved {
  dir: vec3 = vec3(1.);
  ease: (x: f32) => f32 = twice;
  static readonly SPAN = 2.;
  get half(): vec3 { return this.dir * .5; }
  by(t: f32): vec3 { return this.dir * t; }
  static up(): vec3 { return vec3(0., 1., 0.); }
}
declare const cam: uniform<vec4>;
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const r = new Ray();
  const p = r.by(1.) + Ray.up() + r.half + r.dir;
  const n = Math.sin(uv.x) + Math.PI + Ray.SPAN;
  const xs: array<f32, 2> = [1., 2.];
  const each: array<f32, 2> = xs.map((x) => x * 2.);
  return cam + vec4(p, n + each[0] + r.ease(1.));
}
`;

describe('the semantic token of a method', () => {
  it('is in a program that both halves take', () => {
    bothTake(METHODS);
  });

  it('is a function where the method is declared', () => {
    const token = tokensOf(METHODS);
    expect(token('Moved { |by|(t')).toBe('function declaration');
    expect(token('\n  |by|(t')).toBe('function declaration');
    expect(token('static |up|()')).toBe('function declaration');
  });

  it("is a function where the method is called, an author's and a built-in one", () => {
    const token = tokensOf(METHODS);
    expect(token('r.|by|(1.)')).toBe('function');
    expect(token('Ray.|up|()')).toBe('function');
    expect(token('Math.|sin|(')).toBe('function');
    expect(token('xs.|map|(')).toBe('function');
  });

  it('is the token of a field that holds a function too, as in TypeScript', () => {
    const token = tokensOf(METHODS);
    expect(token('\n  |ease|: (x')).toBe('function declaration');
    expect(token('r.|ease|(1.)')).toBe('function');
  });

  it('leaves a field of a value, an accessor, a component and a constant member a property', () => {
    const token = tokensOf(METHODS);
    expect(token('\n  |dir|: vec3')).toBe('property declaration');
    expect(token('this.|dir| * t')).toBe('property');
    expect(token('r.|dir|;')).toBe('property');
    expect(token('get |half|()')).toBe('property declaration');
    expect(token('r.|half| +')).toBe('property');
    expect(token('uv.|x|)')).toBe('property');
    expect(token('Ray.|SPAN|')).toBe('property readonly');
    expect(token('Math.|PI|')).toBe('property readonly');
  });

  it('leaves a resource readonly at its declaration and at its use', () => {
    const token = tokensOf(METHODS);
    expect(token('const |cam|:')).toBe('resource declaration readonly');
    expect(token('return |cam| +')).toBe('resource readonly');
  });
});

const TYPES = `"use typeshade";
type Shift = f32;
function Shift(x: f32): f32 { return x + 1.; }
export type { Shift };
type Mode = f32;
const Mode = 2.;
declare const cam: uniform<vec4>;
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const n: f32 = f32(3) + f32(uv.x);
  const v: vec2 = vec2(1., 2.);
  const w: vec2f = vec2f(1., 2.);
  const m: mat2x2 = mat2x2(1., 0., 0., 1.);
  const list: array<f32, 2> = array<f32, 2>(1., 2.);
  const xs: array<f32, 2> = [1., 2.];
  const each: array<f32, 2> = xs.map(Shift);
  const s: Shift = Shift(1.);
  const k: Mode = Mode;
  return cam + vec4(v + w + m[0], n + list[0] + each[0], s + k);
}
`;

describe('the semantic token of a type name that is a function too', () => {
  it('is in a program that both halves take', () => {
    bothTake(TYPES);
  });

  it('is one token for the call of a scalar, a vector, a matrix and an array', () => {
    const token = tokensOf(TYPES);
    expect(token('= |f32|(3)')).toBe('function');
    expect(token('+ |f32|(uv')).toBe('function');
    expect(token('= |vec2|(')).toBe('function');
    expect(token('= |vec2f|(')).toBe('function');
    expect(token('= |mat2x2|(')).toBe('function');
    expect(token('= |array|<')).toBe('function');
  });

  it('is a function where the name is passed as a value', () => {
    expect(tokensOf(TYPES)('map(|Shift|)')).toBe('function');
  });

  it('stays a type in a type position, a type argument of a call among them', () => {
    const token = tokensOf(TYPES);
    expect(token('n: |f32| =')).toBe('type gpu');
    expect(token('v: |vec2| =')).toBe('type gpu');
    expect(token('w: |vec2f| =')).toBe('type gpu');
    expect(token('m: |mat2x2| =')).toBe('type gpu');
    expect(token('list: |array|<')).toBe('type');
    expect(token('= array<|f32|, 2>')).toBe('type gpu');
    expect(token('type Shift = |f32|')).toBe('type gpu');
  });

  it("follows an author's own type alias that shares its name with a function", () => {
    const token = tokensOf(TYPES);
    expect(token('type |Shift| =')).toBe('type declaration');
    expect(token('s: |Shift| =')).toBe('type');
    expect(token('export type { |Shift| }')).toBe('type');
    expect(token('function |Shift|(')).toBe('function declaration');
    expect(token('= |Shift|(1.)')).toBe('function');
  });

  it('leaves an alias that shares its name with a constant as TypeScript has it', () => {
    expect(tokensOf(TYPES)('= |Mode|;')).toBe('type readonly');
  });
});
