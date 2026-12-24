// Verifies: Rule 1.3, Rule 11.27 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { inline, mangle, minify, obfuscate, prune } from '../../emit-prod.js';
import { emitGlslModule, emitModule, packModule, reflect } from '../../index.js';
import type { EmitPlugin } from '../emit.js';
import { spellingsOf } from '../spelling-plan.js';
import { applyIRPlugins } from './plugins.js';

const moduleOf = (source: string) => bothTake(`"use typeshade";\n${source}`).result.module;

const PROGRAM = `declare const out: storage<array<f32>, 'read_write'>;
interface G { o: f32; s: f32; t: vec4 }
function snap(g: G, x: f32): f32 { return (g.o + g.s) - g.o + x * g.t.x; }
function wave(a: f32, b: i32, x: f32): f32 { return tan(a) + f32(abs(b)) + x; }
@compute([1]) export function main() {
  const x = out[0];
  out[1] = snap({ o: 16777216., s: 1., t: vec4(x) }, x) + snap({ o: 33554432., s: 1., t: vec4(x + 1.) }, x + 1.);
  out[2] = wave(1.5707, -2147483648, x) + wave(1.1, -5, x + 1.);
}`;

const ORDERS: readonly (readonly EmitPlugin[])[] = [
  [inline()],
  [inline(), ...obfuscate()],
  [...obfuscate(), inline()],
  [mangle(), inline(), minify({ numbers: 'f32' })],
  [minify(), inline(), prune()],
];

describe('the constants an IR plugin leaves in WGSL', () => {
  it('are computed in the target type, for a struct literal and a scalar argument', () => {
    const text = emitModule(moduleOf(PROGRAM), { plugins: [inline()] });
    expect(text).toContain('out[1] = ((0.0 + (x * x)) + (0.0 + (_gv0 * _gv0)));');
    expect(text).toContain('let _c4 = 1.5707;');
    expect(text).toContain('tan(_c4) + f32(-2147483648)');
  });

  it('stay so in each order of the plugins', () => {
    for (const plugins of ORDERS) {
      const text = emitModule(moduleOf(PROGRAM), { plugins }).replace(/\s/g, '');
      expect(text).not.toMatch(/16777216|abs\(|tan\(1\.5707\)/);
      expect(text).toContain('f32(-2147483648)');
    }
  });

  it('leave no constant column index that either target refuses', () => {
    const m = moduleOf(`declare const out: storage<array<f32>, 'read_write'>;
function column(a: mat3x3f, i: i32, x: f32): f32 { return a[i].x + x * x; }
@compute([1]) export function main() {
  const a = mat3x3f(1., 2., 3., 4., 5., 6., 7., 8., 9.);
  out[2] = column(a, 5, out[0]) + column(a, 7, out[1]);
}`);
    const wgsl = emitModule(m, { plugins: [inline()] });
    expect(wgsl).not.toMatch(/\[[57]\]\.x/);
    expect(wgsl).toMatch(/let _c\d+ = 5;/);
    expect(emitModule(m)).not.toContain('let _c');
  });

  it('adds nothing on GLSL, whose literals have a type', () => {
    const m = moduleOf(`function snap(o: f32, s: f32, x: f32): f32 { return (o + s) - o + x * x; }
@fragment export function fs(q: location<0, vec2>): vec4 {
  return vec4(snap(16777216., 1., q.x), snap(33554432., 1., q.y), 0., 1.);
}`);
    const text = emitGlslModule(m, 'fragment', { plugins: [inline()] });
    expect(text).not.toContain('16777216');
  });
});

const NAMED = `class Row { a: f32 = 1.; }
declare const abs: override<f32>;
declare const step: uniform<f32>;
declare const out: storage<array<f32>, 'read_write'>;
@compute([1]) export function main() {
  const abs_ = 2.;
  const r = new Row();
  out[0] = abs_ + abs + r.a + step;
}`;

describe('the names of a production emit', () => {
  it('are the ones that reflect() and packModule() give, under each plugin', () => {
    const m = moduleOf(NAMED);
    for (const plugins of [...ORDERS, [prune()], obfuscate(), [mangle()]]) {
      const manifest = packModule(m, { emit: { plugins } });
      for (const report of [reflect(m), manifest]) {
        const text = emitModule(m, { plugins });
        for (const o of report.overrides) expect(text).toContain(`override ${o.emitted}:`);
        for (const e of report.entries) expect(text).toContain(`fn ${e.emitted}(`);
      }
      for (const b of reflect(m).bindGroups.flatMap((g) => g.entries))
        expect(manifest.wgsl).toMatch(new RegExp(`> ?${b.emitted}:`));
      expect(manifest.overrides.map((o) => o.emitted)).toEqual(['abs_1']);
    }
  });

  it('are the same for a plugin that asks after another one', () => {
    const seen: (string | undefined)[] = [];
    const probe: EmitPlugin = {
      name: 'probe',
      transformIR: (lowered) => {
        seen.push(spellingsOf(lowered).wgsl.overrides.get('abs'));
        return lowered;
      },
    };
    const helped = `${NAMED}\nfunction sq(x: f32): f32 { if (x > step) { out[1] = x; } return x * x; }
@compute([1]) export function other() { out[2] = sq(out[3]) + sq(out[4]); }`;
    emitModule(moduleOf(helped), { plugins: [inline(), probe] });
    expect(seen).toEqual(['abs_1']);
  });

  it('is left as lowered when no plugin changes the module', () => {
    const m = moduleOf(PROGRAM);
    expect(applyIRPlugins(m, { plugins: [minify()] }, 'wgsl')).toBe(m);
  });
});
