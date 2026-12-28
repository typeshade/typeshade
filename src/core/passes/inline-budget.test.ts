import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { inline } from '../../emit-prod.js';
import { emitGlslModule, emitModule } from '../../index.js';
import { forceInline, type InlineDecision, type InlineOpaque } from './force-inline.js';
import { moduleOps } from './inline-budget.js';
import { deadFnElim, memberFold } from './opt/index.js';
import { lowerForBackend } from '../emit.js';
import { wgslBackend } from '../backends/wgsl.js';

const moduleOf = (body: string) => {
  const r = compile(`"use typeshade";\n${body}`);
  expect(r.diagnostics).toEqual([]);
  return r.module;
};

const ENTRY = `@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(f(q.x), f(q.y), f(q.x + 1.), f(q.y + 1.));
}
`;

const FOUR_CALLS = moduleOf(`function f(x: f32): f32 {
  let s = x;
  s = s * 1.1 + 2.;
  s = s * s + x;
  s = s * 3. - x;
  s = s * s + 4.;
  return s;
}
${ENTRY}`);

const ONE_AND_MANY = moduleOf(`function once(x: f32): f32 {
  let s = x * x;
  return s + x;
}
function f(x: f32): f32 {
  let s = x * 2. + 1.;
  return s * s + x;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(f(q.x), f(q.y), f(q.x + 1.), once(q.y));
}
`);

const DOUBLES = moduleOf(`function f(x: f64): f64 {
  return x * x + x;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  const a: f64 = f(f64(q.x));
  const b: f64 = f(f64(q.y));
  return vec4(f32(a), f32(b), 0., 1.);
}
`);

const PAIR = moduleOf(`function g(x: f32): f32 {
  let s = x * 3.;
  return s * s;
}
function plain(x: f32): f32 {
  let s = x + 3.;
  return s * s;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(g(q.x), g(q.y), plain(q.x), plain(q.y));
}
`);

const TIES = moduleOf(`function b(x: f32): f32 {
  return x * 2.;
}
function a(x: f32): f32 {
  return x * 3.;
}
function once(x: f32): f32 {
  return x * 4.;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(b(q.x) + b(q.y), a(q.x) + a(q.y), once(q.x), 1.);
}
`);

const EARLY_RETURN = moduleOf(`function a(x: f32): f32 {
  if (x > 1.) {
    return 2.;
  }
  return x;
}
function b(x: f32): f32 {
  return x * 4.;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(a(q.x), b(q.y), 0., 1.);
}
`);

const flagged = (m: ReturnType<typeof moduleOf>, name: string): ReturnType<typeof moduleOf> => ({
  ...m,
  funcs: m.funcs.map((f) => (f.name === name ? { ...f, opaque: true } : f)),
});

const MODES: readonly InlineOpaque[] = ['keep', 'single-call', 'all'];

const names = (m: ReturnType<typeof moduleOf>): string[] => m.funcs.map((f) => f.name);

describe('maxGrowth caps every helper that inline() flattens', () => {
  for (const opaque of MODES) {
    it(`keeps a helper with four call sites under a cap of 0, 1 and 2 (${opaque})`, () => {
      for (const maxGrowth of [0, 1, 2]) {
        const report: InlineDecision[] = [];
        const out = forceInline(FOUR_CALLS, opaque, { maxGrowth, report });
        expect(out).toBe(FOUR_CALLS);
        expect(report.map((d) => [d.fn, d.callSites, d.inlined, d.reason])).toEqual([
          ['f', 4, false, 'over-budget'],
        ]);
      }
    });

    it(`inlines it when the cap holds the copies (${opaque})`, () => {
      const report: InlineDecision[] = [];
      const out = forceInline(FOUR_CALLS, opaque, { maxGrowth: 4, report });
      expect(names(out)).toEqual(['fs']);
      expect(report.map((d) => [d.fn, d.inlined, d.reason])).toEqual([['f', true, 'inlined']]);
      expect(report[0]!.growth).toBe(moduleOps(out) / moduleOps(FOUR_CALLS));
      expect(report[0]!.growth).toBeLessThanOrEqual(4);
    });

    it(`always inlines a helper with one call site (${opaque})`, () => {
      const report: InlineDecision[] = [];
      const out = forceInline(ONE_AND_MANY, opaque, { maxGrowth: 0, report });
      expect(names(out)).toEqual(['f', 'fs']);
      expect(report.map((d) => [d.fn, d.inlined])).toEqual([
        ['once', true],
        ['f', false],
      ]);
    });
  }

  it('reaches the plugin, on both targets', () => {
    for (const emit of [
      (cap: number) => emitModule(FOUR_CALLS, { plugins: [inline({ maxGrowth: cap })] }),
      (cap: number) =>
        emitGlslModule(FOUR_CALLS, 'fragment', { plugins: [inline({ maxGrowth: cap })] }),
    ]) {
      expect(emit(1)).toContain('f(q.x)');
      expect(emit(4)).not.toContain('f(q.x)');
    }
  });

  it('counts a flagged helper and a plain one against the same cap', () => {
    for (const opaque of ['single-call', 'all'] as const) {
      const report: InlineDecision[] = [];
      expect(forceInline(flagged(PAIR, 'g'), opaque, { maxGrowth: 1, report }).funcs).toHaveLength(
        3,
      );
      expect(report.map((d) => [d.fn, d.reason])).toContainEqual(['plain', 'over-budget']);
      if (opaque === 'all')
        expect(report.map((d) => [d.fn, d.reason])).toContainEqual(['g', 'over-budget']);
    }
  });

  it("holds 'keep' under a cap on the emulation library", () => {
    const text = emitModule(DOUBLES, { plugins: [inline({ opaque: 'keep', maxGrowth: 100 })] });
    expect(text.match(/^fn /gm)).toHaveLength(8);
    expect(text).toBe(emitModule(DOUBLES, { plugins: [inline({ opaque: 'keep' })] }));
  });

  it("unlocks a flagged helper under 'single-call' only where it has one call site", () => {
    const many = forceInline(flagged(PAIR, 'g'), 'single-call', { maxGrowth: 100 });
    expect(names(many)).toContain('g');
    expect(names(many)).not.toContain('plain');
    const once = forceInline(flagged(ONE_AND_MANY, 'once'), 'single-call', { maxGrowth: 0 });
    expect(names(once)).not.toContain('once');
    const kept = forceInline(flagged(ONE_AND_MANY, 'once'), 'keep', { maxGrowth: 0 });
    expect(names(kept)).toContain('once');
  });

  it('leaves a flagged helper locked while it flattens another', () => {
    const out = forceInline(flagged(PAIR, 'g'), 'keep', { maxGrowth: 100 });
    expect(names(out)).toEqual(['g', 'fs']);
    expect(out.funcs.find((f) => f.name === 'g')?.opaque).toBe(true);
  });

  it('cleans what a flattened emulation helper leaves, unless the policy is keep', () => {
    const lowered = lowerForBackend(DOUBLES, wgslBackend);
    const out = forceInline(lowered, 'all', { maxGrowth: 100 });
    expect(out.funcs).toEqual(deadFnElim(memberFold(out)).funcs);
    expect(out.funcs.length).toBe(1);
  });

  it('takes the fewest call sites first, then by name', () => {
    const report: InlineDecision[] = [];
    forceInline(TIES, 'keep', { maxGrowth: 100, report });
    expect(report.map((d) => d.fn)).toEqual(['once', 'a', 'b']);
  });

  it('reports each helper once, in the order of its last decision', () => {
    const report: InlineDecision[] = [];
    forceInline(EARLY_RETURN, 'keep', { maxGrowth: 100, report });
    expect(report.map((d) => [d.fn, d.reason])).toEqual([
      ['b', 'inlined'],
      ['a', 'not-inlinable'],
    ]);
  });

  it('gives the same result for the same module', () => {
    const run = () => {
      const report: InlineDecision[] = [];
      const code = emitModule(DOUBLES, {
        plugins: [inline({ opaque: 'all', maxGrowth: 2, report })],
      });
      return { code, report };
    };
    expect(run()).toEqual(run());
  });

  it('refuses growth under a NaN cap, as under 0', () => {
    for (const opaque of MODES) {
      const report: InlineDecision[] = [];
      expect(forceInline(FOUR_CALLS, opaque, { maxGrowth: NaN, report })).toBe(FOUR_CALLS);
      expect(report.map((d) => d.reason)).toEqual(['over-budget']);
      expect(names(forceInline(ONE_AND_MANY, opaque, { maxGrowth: NaN }))).toEqual(['f', 'fs']);
    }
  });

  it('leaves the result without a cap as it was', () => {
    for (const opaque of MODES)
      expect(forceInline(FOUR_CALLS, opaque, { report: [] })).toEqual(
        forceInline(FOUR_CALLS, opaque),
      );
    expect(names(forceInline(FOUR_CALLS))).toEqual(['fs']);
  });
});
