// Verifies: Rule 12.6 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { compileTsSource } from './source-file.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { LEVELS, expectValue, takeForm, wgslAt, type Level } from '../../testing/direct-form.js';

const errorsOf = (src: string): string[] =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const editorOf = (src: string): string[] => {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', src);
  return service.getDiagnostics('a.ts').map((d) => `${String(d.code)} ${d.message}`);
};

const fs = (body: string, consts = ''): string => `"use typeshade"
${consts}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let y: f32 = uv.x
  let x: u32 = u32(uv.y * 8.)
  let s: i32 = i32(uv.y * 8.) - 4
  let v: vec2 = uv
  ${body}
  return vec4(y, f32(x), f32(s), v.x)
}
`;

const AT = [0.5, 1.5, 3] as const;

describe('a clamp whose constant bounds cross, written in a function (change 0168, P1)', () => {
  it('takes two numbers, in both halves, with the value of min(max(e, low), high)', () => {
    const cases: [string, string, string, number][] = [
      ['clamp(uv.x, 2., 1.)', 'min(max(uv.x, 2.0), 1.0)', '', 1],
      ['f32(clamp(i32(uv.x), 2, 1))', 'f32(min(max(i32(uv.x), 2), 1))', '', 1],
      ['f32(clamp(u32(uv.x), u32(5), u32(2)))', 'f32(min(max(u32(uv.x), 5u), 2u))', '', 2],
      ['clamp(uv.x, 1., 0.5)', 'min(max(uv.x, 1.0), 0.5)', '', 0.5],
    ];
    for (const [expr, wgsl, before, want] of cases) {
      const halves = takeForm(expr, before);
      for (const level of LEVELS) expect(wgslAt(halves, level), expr).toContain(wgsl);
      for (const x of AT) expect(expectValue(halves, x), `${expr} at ${String(x)}`).toBe(want);
    }
  });

  it('takes a constant argument, which O2 settles to the crossed value', () => {
    const halves = takeForm('f32(clamp(f32(5), 2, 1))');
    for (const level of ['O0', 'O1'] as const) {
      expect(wgslAt(halves, level)).toContain('f32(min(max(5.0, 2.0), 1.0))');
    }
    expect(wgslAt(halves, 'O2')).toContain('f32(1.0)');
    expect(expectValue(halves, 1.5)).toBe(1);
    const written = takeForm('f32(clamp(5, 2, 1))');
    for (const level of LEVELS) expect(wgslAt(written, level)).toContain('f32(1.0)');
    expect(expectValue(written, 1.5)).toBe(1);
    expect(expectValue(takeForm('clamp(0.5, 2., 1.)'), 1.5)).toBe(1);
  });

  it('takes the value of a module const, a local const and arithmetic over them', () => {
    const cases: [string, string, string, readonly Level[]][] = [
      ['clamp(uv.x, LO, HI)', '', 'const LO: f32 = 1.\nconst HI: f32 = 0.5', LEVELS],
      ['clamp(uv.x, lo, hi)', '  const lo = 1.\n  const hi = 0.5\n', '', ['O1', 'O2']],
      ['f32(clamp(u32(uv.x), N + 3, N))', '', 'const N: u32 = 2', LEVELS],
    ];
    for (const [expr, before, module, levels] of cases) {
      const halves = takeForm(expr, before, module);
      for (const level of levels) expect(wgslAt(halves, level), expr).toContain('min(max(');
      for (const x of AT) expect(Number.isNaN(expectValue(halves, x)), expr).toBe(false);
    }
  });

  it('takes a vector pair that crosses in one component', () => {
    const halves = takeForm('v.y', '  const v = clamp(uv, vec2(0., 2.), vec2(1.))\n');
    for (const level of LEVELS) expect(wgslAt(halves, level)).toContain('min(max(uv, ');
    for (const x of AT) expect(expectValue(halves, x)).toBe(1);
  });
});

describe('a clamp that Tint takes (#373)', () => {
  it('takes what Tint takes: bounds in order, equal, one f32 apart from nothing, or not constant', () => {
    for (const body of [
      'x = clamp(x, 2, 5)',
      'x = clamp(x, 3, 3)',
      'y = clamp(y, 1.00000001, 1.)',
      'y = clamp(y, 0., -0.)',
      'v = clamp(v, vec2(0., 1.), vec2(1.))',
      'y = clamp(y, 1., uv.y)',
      'const k = x\n  x = clamp(x, (k - k) + 5, (k - k) + 2)',
    ]) {
      expect(errorsOf(fs(body)), body).toEqual([]);
      expect(editorOf(fs(body)), body).toEqual([]);
    }
  });

  it('writes a pair the optimizer makes constant as min(max(e, low), high)', () => {
    const src = fs('const k = x\n  x = clamp(x, (k - k) + 5, (k - k) + 2)');
    const r = compile(src, { fileName: 'm.shade.ts' });
    expect(r.diagnostics).toEqual([]);
    const wgsl = emitModuleAt(r.module, 'O2');
    expect(wgsl).toContain('min(max(x, 5u), 2u)');
    expect(wgsl).not.toContain('clamp(');
  });
});

describe('a crossed clamp proved through constants is written as min(max(e, low), high)', () => {
  it('writes a crossed pair of local constants as min(max) at every level', () => {
    const cases: [string, string, string, number, number][] = [
      ['clamp(uv.x, lo, hi)', 'const lo = 1.\n  const hi = 0.5\n', 'min(max(uv.x,', 1.5, 0.5],
      ['clamp(uv.x, lo, hi)', 'const lo = 1.\n  const hi = 0.5\n', 'min(max(uv.x,', 0.25, 0.5],
      [
        'f32(clamp(i32(uv.x), lo, hi))',
        'const lo = 2\n  const hi = 1\n',
        'min(max(i32(uv.x),',
        3,
        1,
      ],
      ['clamp(vec2(uv.x), vec2(2., 0.), vec2(1., 1.)).x', '', 'min(max(vec2<f32>(uv.x),', 0.5, 1],
    ];
    for (const [expr, before, wgsl, x, want] of cases) {
      const halves = takeForm(expr, before);
      for (const level of LEVELS) {
        expect(wgslAt(halves, level), `${expr} ${level}`).toContain(wgsl);
        expect(wgslAt(halves, level), `${expr} ${level}`).not.toContain('clamp(');
      }
      expect(expectValue(halves, x), expr).toBe(want);
    }
  });

  it('writes a crossed pair of vector constants as min(max) at every level', () => {
    const local = '  const lo = vec2(1., 0.)\n  const hi = vec2(0.5, 1.)\n';
    const localInt = '  const lo = vec2i(3, 0)\n  const hi = vec2i(1, 2)\n';
    const module = 'const LO = vec2(1., 0.);\nconst HI = vec2(0.5, 1.);';
    const moduleInt = 'const LO = vec2i(3, 0);\nconst HI = vec2i(1, 2);';
    const cases: [string, string, string, string, number][] = [
      ['clamp(uv, lo, hi).x', local, '', 'min(max(uv, lo), hi)', 0.5],
      ['clamp(uv, lo, vec2(0.5, 1.)).x', local, '', 'min(max(uv, lo), ', 0.5],
      ['clamp(uv, LO, HI).x', '', module, 'min(max(uv, LO), HI)', 0.5],
      ['f32(clamp(vec2i(uv * 4.), lo, hi).x)', localInt, '', 'min(max(vec2<i32>(', 1],
      ['f32(clamp(vec2i(uv * 4.), LO, HI).x)', '', moduleInt, 'min(max(vec2<i32>(', 1],
      ['clamp(uv, vec2(1., 0.), vec2(0.5, 1.)).x', '', '', 'min(max(uv, vec2<f32>(1.0, 0.0))', 0.5],
    ];
    for (const [expr, before, module, wgsl, want] of cases) {
      const halves = takeForm(expr, before, module);
      for (const level of LEVELS) {
        expect(wgslAt(halves, level), `${expr} ${level}`).toContain(wgsl);
        expect(wgslAt(halves, level), `${expr} ${level}`).not.toContain('clamp(');
      }
      for (const x of AT) expect(expectValue(halves, x), `${expr} at ${String(x)}`).toBe(want);
    }
  });

  it('takes a vector pair crossed in one component the way the literal form does', () => {
    const local = '  const lo = vec2(1., 0.)\n  const hi = vec2(0., 0.5)\n';
    const written = takeForm('clamp(uv, vec2(1., 0.), vec2(0., 0.5)).y', '');
    const named = takeForm('clamp(uv, lo, hi).y', local);
    for (const level of LEVELS) {
      expect(wgslAt(written, level)).toContain('min(max(uv, vec2<f32>(1.0, 0.0))');
      expect(wgslAt(named, level)).toContain('min(max(uv, lo), hi)');
    }
    for (const x of AT) expect(expectValue(named, x)).toBe(expectValue(written, x));
  });

  it('keeps clamp for a vector pair in order and for a vector that is written to', () => {
    const cases: [string, string][] = [
      ['clamp(uv, lo, hi).x', '  const lo = vec2(0., 0.)\n  const hi = vec2(1., 1.)\n'],
      [
        'clamp(uv, lo, hi).x',
        '  const lo = vec2(1., 0.)\n  const hi = vec2(0.5, 1.)\n  lo.x = 0.\n',
      ],
      ['clamp(uv, lo, hi).x', '  let lo = vec2(1., 0.)\n  const hi = vec2(0.5, 1.)\n'],
    ];
    for (const [expr, before] of cases) {
      expect(wgslAt(takeForm(expr, before), 'O0'), before).toContain('clamp(');
    }
  });

  it('keeps clamp for an uncrossed pair and for a bound that is not constant', () => {
    for (const [expr, before] of [
      ['clamp(uv.x, lo, hi)', 'const lo = 0.5\n  const hi = 1.\n'],
      ['clamp(uv.x, uv.y, 1.)', ''],
      ['f32(clamp(i32(uv.x), 1, 2))', ''],
    ] as const) {
      const halves = takeForm(expr, before);
      expect(wgslAt(halves, 'O0'), expr).toContain('clamp(');
    }
  });
});
