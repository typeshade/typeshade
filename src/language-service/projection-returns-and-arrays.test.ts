// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { createTypeshadeLanguageService } from './service.js';
import { planInsertions } from './projection.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { open } from './projection-fixtures.js';

const RETURNS = `"use typeshade";
function glow(p: vec2) {
  return p * 0.5;
}
class Orbit {
  r: f32 = 1.;
  at(t: f32) {
    return vec2(cos(t), sin(t)) * this.r;
  }
  get twice() {
    return vec2(this.r) * 2.;
  }
}
function tint(c: vec2): f32 {
  return c.x;
}
function apply(f: (x: vec2) => vec2, v: vec2): vec2 {
  return f(v);
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const o = new Orbit();
  const half = (q: vec2) => q * 0.5;
  const k = 2.;
  const a = apply((x) => x * k, uv) + apply(x => x * k, uv);
  const b = apply(function (x) { return x * k; }, uv);
  const t = glow(uv).x + tint(glow(uv)) + o.at(1.).y + o.twice.x + half(uv).x;
  return vec4(a.x + b.y + t, 0., 0., 1.);
}
`;

const RLINES = RETURNS.split('\n');

const rat = (line: number, text: string, plus = 0) => ({
  line,
  character: RLINES[line]!.indexOf(text) + plus,
});

describe('a function whose return does vector arithmetic has its vector type in the editor', () => {
  const service = () => {
    const s = createTypeshadeLanguageService();
    s.openDocument('r.shade.ts', RETURNS);
    return s;
  };

  it('reports nothing on a program the compiler accepts', () => {
    expect(service().getDiagnostics('r.shade.ts')).toEqual([]);
  });

  it('writes the return type after the parameter list, and parenthesizes a bare parameter', () => {
    const written = planInsertions(RETURNS, 'r.shade.ts').map(
      (i) => `${RETURNS.slice(Math.max(0, i.at - 8), i.at)}|${i.text}`,
    );
    expect(written).toEqual([
      'p: vec2)|: vec2',
      '(t: f32)|: vec2',
      ' twice()|: vec2',
      'q: vec2)|: vec2',
      ' const a|: vec2',
      'pply((x)|: vec2',
      '+ apply(|(',
      ' apply(x|)',
      ' apply(x|: vec2',
      ' const b|: vec2',
      'tion (x)|: vec2',
    ]);
  });

  it('hovers and completes the call as a vec2', () => {
    const s = service();
    const labels = s.getCompletions('r.shade.ts', rat(25, 'glow(uv).x', 9)).map((c) => c.label);
    expect(labels).toEqual(expect.arrayContaining(['x', 'y', 'xy']));
    const hover = s.getHover('r.shade.ts', rat(1, 'glow', 1));
    expect(hover?.contents).toContain('vec2');
    expect(hover?.contents).not.toContain('number');
    expect(hover?.range).toEqual({ start: rat(1, 'glow'), end: rat(1, 'glow', 4) });
  });

  it('colours the text as written, and leaves alone a written type or a return with no arithmetic', () => {
    const tokens = service()
      .getSemanticTokens('r.shade.ts')
      .filter((t) => t.line === 1)
      .map((t) => RLINES[1]!.slice(t.character, t.character + t.length));
    expect(tokens).not.toContain(': vec2');
    expect(tokens).toEqual(expect.arrayContaining(['glow', 'p', 'vec2']));
    const plain = `"use typeshade";
function a(p: vec2): vec2 {
  return p * 0.5;
}
function b(p: vec2) {
  return vec2(p.y, p.x);
}
export function c(p: vec2) {
  return length(p) * 2.;
}
`;
    const at = plain.indexOf('c(p: vec2)') + 'c(p: vec2)'.length;
    expect(planInsertions(plain, 'p.shade.ts')).toEqual([{ at, text: ': f32' }]);
  });

  it('writes the return type of a function that returns a mask or a bitwise result', () => {
    const src = `"use typeshade";
function inside(p: vec3, lo: vec3) {
  return lo <= p;
}
function flip(a: vec3u) {
  return ~a;
}
export function f(p: vec3, a: vec3u): f32 {
  return select(0., 1., all(inside(p, vec3(0.)))) + f32(flip(a).x);
}
`;
    expect(
      planInsertions(src, 'm.shade.ts').map((i) => `${src.slice(i.at - 8, i.at)}|${i.text}`),
    ).toEqual(['o: vec3)|: vec3b', ': vec3u)|: vec3u']);
    const s = createTypeshadeLanguageService();
    s.openDocument('m.shade.ts', src);
    expect(s.getDiagnostics('m.shade.ts')).toEqual([]);
  });
});

describe('a scalar field or a scalar return the document leaves unannotated (0015 class B)', () => {
  const src = `"use typeshade";
class Ring {
  static readonly MIN_WIDTH = 0.01;
  static drawn = 0.;
  #width = 0.05;
  r: f32 = 1.;
  get period() {
    return this.r * 2.;
  }
  width() {
    return max(this.#width, Ring.MIN_WIDTH);
  }
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const ring = new Ring();
  const falloff = (d: f32) => 0.004 / (d * d + 0.002);
  return vec4(ring.period + ring.width() + falloff(uv.x), 0., 0., 1.);
}
`;

  it('writes f32 after each unannotated scalar field and scalar return, and marks the private name', () => {
    const written = planInsertions(src, 'ring.shade.ts').map(
      (i) => `${src.slice(Math.max(0, i.at - 12), i.at)}|${i.text}`,
    );
    expect(written).toEqual([
      'ly MIN_WIDTH|: f32',
      'static drawn|: f32',
      '0.;\n  #width|: f32',
      'get period()|: f32',
      'WIDTH);\n  }\n|; readonly [key: symbol]: never;',
      'f = (d: f32)|: f32',
    ]);
  });

  it('is a program both halves accept, and the editor hovers each as the compiler types it', () => {
    const compiled = compileTsSource(src);
    expect(compiled.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const typeAt = (text: string): string | undefined => {
      const start = src.indexOf(text);
      const e = compiled.expressions.find((x) => x.start === start && x.length === text.length);
      return e === undefined ? undefined : JSON.stringify(e.type);
    };
    const f32Type = JSON.stringify({ kind: 'scalar', scalar: 'f32' });
    expect(typeAt('ring.period')).toBe(f32Type);
    expect(typeAt('falloff(uv.x)')).toBe(f32Type);

    const s = createTypeshadeLanguageService();
    s.openDocument('ring.shade.ts', src);
    expect(s.getDiagnostics('ring.shade.ts')).toEqual([]);
    const hover = (text: string, offset: number): string =>
      s.getHover('ring.shade.ts', s.positionAt('ring.shade.ts', src.indexOf(text) + offset))
        ?.contents ?? '';
    expect(hover('ring.period', 'ring.'.length)).toContain('period: f32');
    expect(hover('Ring.MIN_WIDTH', 'Ring.'.length)).toContain('MIN_WIDTH: f32');
    expect(hover('this.#width', 'this.'.length)).toContain('#width: f32');
  });
});

describe('an array reduced from a literal (0015 class C)', () => {
  const src = `"use typeshade";
class Light { pos: vec2; power: f32; }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const lights = array<Light, 2>({ pos: vec2(0.), power: 1. }, { pos: vec2(1.), power: 2. });
  const d = array(uv.x, uv.y, 1.);
  const glow = lights.reduce((sum, l) => sum + l.power / (1. + dot(l.pos - uv, l.pos - uv)), 0.);
  const total = d.reduce((a, s) => a + s, 0.);
  const near = d.reduce((a, b) => min(a, b));
  return vec4(glow, total, near, 1.);
}
`;

  it('writes the running value type as the type argument of a reduce from a value only', () => {
    const written = planInsertions(src, 'r.shade.ts')
      .filter((i) => i.text.startsWith('<'))
      .map((i) => `${src.slice(i.at - 12, i.at)}|${i.text}`);
    expect(written).toEqual(['ights.reduce|<f32, 2>', 'l = d.reduce|<f32, 3>']);
  });

  it('is a program both halves accept, and both type each reduce as an f32', () => {
    const compiled = compileTsSource(src);
    expect(compiled.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const f32Type = JSON.stringify({ kind: 'scalar', scalar: 'f32' });
    for (const call of ['lights.reduce(', 'd.reduce((a, s)', 'd.reduce((a, b)']) {
      const start = src.indexOf(call);
      const e = compiled.expressions.find((x) => x.start === start);
      expect(JSON.stringify(e?.type)).toBe(f32Type);
    }

    const s = createTypeshadeLanguageService();
    s.openDocument('r.shade.ts', src);
    expect(s.getDiagnostics('r.shade.ts')).toEqual([]);
    const method = (text: string): string =>
      s.getHover('r.shade.ts', s.positionAt('r.shade.ts', src.indexOf(text) + text.length - 3))
        ?.contents ?? '';
    expect(method('lights.reduce')).toContain('reduce<f32, 2>(');
    expect(method('lights.reduce')).toContain(
      'array: array<Light, 2>) => f32, initialValue: f32): f32',
    );
    expect(method('total = d.reduce')).toContain('initialValue: f32): f32');
  });
});

it('array bindings keep compiler types, identifier ranges, references and diagnostics in the editor (0086)', () => {
  const src = `"use typeshade";
export function run(): f32 {
  const [, first]: [u32, u32] = [1, 2];
  const [{ x: value }] = array(vec2(3., 4.));
  return f32(first) + value;
}`;
  const s = open(src);
  expect(s.getDiagnostics('a.shade.ts')).toEqual([]);
  expect(s.getHover('a.shade.ts', { line: 2, character: 12 })?.contents).toContain(
    'const first: u32',
  );
  const h = s.getHover('a.shade.ts', { line: 3, character: 15 });
  expect(h?.contents).toContain('const value: f32');
  expect(h?.range).toEqual({ start: { line: 3, character: 14 }, end: { line: 3, character: 19 } });
  expect(
    s.getReferences('a.shade.ts', { line: 2, character: 12 }).map((r) => r.range.start),
  ).toEqual([
    { line: 2, character: 11 },
    { line: 4, character: 13 },
  ]);
});
