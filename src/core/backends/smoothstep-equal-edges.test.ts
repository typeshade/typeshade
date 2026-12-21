// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import type { Expr, ModuleDecl } from '../ir/index.js';
import { f32T, vec2fT } from '../ir/index.js';
import { lowerForBackend } from '../emit.js';
import { emitFuncs, emitModuleAt, wgslBackend } from './wgsl.js';
import { emitGlslModule } from './glsl.js';

const BANDS = `"use typeshade";
const EDGE = 0.25;
function band(lo: f32, hi: f32, x: f32): f32 { return smoothstep(lo, hi, x); }
function bandv(lo: vec2, hi: vec2, x: vec2): vec2 { return smoothstep(lo, hi, x); }
function lanes(x: vec2): vec2 { return bandv(vec2(0., 0.5), vec2(1., 0.5), x); }
function at(x: f32): f32 { return band(1., 1., x); }
function between(x: f32): f32 { return band(0., 1., x); }
function crossed(x: f32): f32 { return band(2., 1., x); }
function level(lo: f32, x: f32): f32 { return band(lo, lo, x); }
`;
const entry = (call: string): string =>
  `@fragment export function fs(uv: location<0, vec2>): vec4 { return ${call}; }\n`;
const BAND = `"use typeshade";
const EDGE = 0.25;
function band(lo: f32, hi: f32, x: f32): f32 { return smoothstep(lo, hi, x); }
`;
const BANDV = `function bandv(lo: vec2, hi: vec2, x: vec2): vec2 { return smoothstep(lo, hi, x); }
`;
const program = (call: string): string =>
  call === 'oracle'
    ? BANDS + entry('vec4(0.)')
    : BAND + (call.includes('bandv') ? BANDV : '') + entry(call);

const wgslOf = (call: string): string => bothTake(program(call)).result.wgsl!;
const glslOf = (call: string): string => bothTake(program(call)).result.glsl!.fragment;
const ORACLE = bothTake(program('oracle')).result;

describe('smoothstep with equal edges has one value on every target (Rule 11.27)', () => {
  it('constant equal edges write the settled value alone, on both targets', () => {
    const call = 'vec4(band(EDGE, EDGE, uv.x), 0., 0., 1.)';
    expect(wgslOf(call)).toContain('f32((uv.x > EDGE))');
    expect(wgslOf(call)).not.toContain('smoothstep');
    expect(glslOf(call)).toContain('float((uv.x > EDGE))');
    expect(glslOf(call)).not.toContain('smoothstep');
  });

  it('constant edges that differ keep the bare call, on both targets', () => {
    const call = 'vec4(band(0., 1., uv.x), 0., 0., 1.)';
    expect(wgslOf(call)).toContain('smoothstep(0.0, 1.0, uv.x)');
    expect(wgslOf(call)).not.toContain('_smoothstep_');
    expect(glslOf(call)).toContain('smoothstep(0.0, 1.0, uv.x)');
    expect(glslOf(call)).not.toContain('_smoothstep_');
  });

  it('run-time edges go through a helper with the select form on WGSL', () => {
    const wgsl = wgslOf('vec4(band(uv.y, uv.y, uv.x), 0., 0., 1.)');
    expect(wgsl).toContain('fn _smoothstep_f32(lo: f32, hi: f32, x: f32) -> f32');
    expect(wgsl).toContain('select(smoothstep(lo, hi, x), f32((x > lo)), (lo == hi))');
    expect(wgsl).toContain('_smoothstep_f32(uv.y, uv.y, uv.x)');
  });

  it('run-time edges go through a helper with the ternary on GLSL ES 3.00', () => {
    const glsl = glslOf('vec4(band(uv.y, uv.y, uv.x), 0., 0., 1.)');
    expect(glsl).toContain('float _smoothstep_f32(float lo, float hi, float x)');
    expect(glsl).toContain('((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x))');
  });

  it('edges equal in one component send the whole vector call through the helper', () => {
    const call = 'vec4(bandv(vec2(0., 0.5), vec2(1., 0.5), uv), 0., 1.)';
    expect(wgslOf(call)).toContain('fn _smoothstep_vec2(');
    expect(wgslOf(call)).toContain(
      'select(smoothstep(lo, hi, x), vec2<f32>((x > lo)), (lo == hi))',
    );
    expect(glslOf(call)).toContain('vec2 _smoothstep_vec2(vec2 lo, vec2 hi, vec2 x)');
    expect(glslOf(call)).toContain('smoothstep(lo, hi, x)');
  });

  it('the oracle gives 0 below the edge and at it, and 1 above it', () => {
    for (const [x, want] of [
      [0.5, 0],
      [1, 0],
      [1.5, 1],
    ] as const) {
      expect(ORACLE.eval('at', [x])).toBe(want);
      expect(ORACLE.eval('level', [1, x])).toBe(want);
    }
  });

  it('the oracle keeps the formula for edges in order and for crossed edges', () => {
    expect(ORACLE.eval('between', [0.5])).toBe(0.5);
    expect(ORACLE.eval('crossed', [0.5])).toBe(1);
    expect(ORACLE.eval('crossed', [1.5])).toBe(0.5);
  });

  it('the oracle settles a vector component by component', () => {
    expect(ORACLE.eval('lanes', [[0.5, 0.5]])).toEqual([0.5, 0]);
    expect(ORACLE.eval('lanes', [[0.5, 0.75]])).toEqual([0.5, 1]);
  });
});

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const param = (name: string): Expr => ({ op: 'param', type: f32T, name });
const handWritten = (lo: Expr, hi: Expr): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs: [
    {
      name: 'k',
      params: [{ name: 'x', type: f32T }],
      ret: f32T,
      body: [
        {
          s: 'return',
          expr: { op: 'call', type: f32T, fn: 'smoothstep', args: [lo, hi, param('x')] },
        },
      ],
    },
  ],
});

const paths: readonly [string, (m: ModuleDecl) => string][] = [
  ['emitModuleAt O0', (m) => emitModuleAt(m, 'O0')],
  ['emitModuleAt O1', (m) => emitModuleAt(m, 'O1')],
  ['emitModuleAt O2', (m) => emitModuleAt(m, 'O2')],
  [
    'lowerTimed',
    (m) =>
      lowerForBackend(m, wgslBackend, 'O2', undefined, () => {})
        .funcs.map((f) => wgslBackend.emitFunc(f))
        .join('\n'),
  ],
  ['emitFuncs', (m) => emitFuncs(m.funcs)],
];

describe('every emit path that settles constants also settles equal smoothstep edges (Rule 11.27)', () => {
  for (const [name, emit] of paths) {
    it(`${name}: equal constant edges give the settled value, run-time edges the helper`, () => {
      const settled = emit(handWritten(lit(0.5), lit(0.5)));
      expect(settled).toContain('f32((x > 0.5))');
      expect(settled).not.toContain('smoothstep');
      const helper = emit(handWritten(param('x'), lit(1)));
      expect(helper).toContain('_smoothstep_f32(');
      expect(helper).toContain('select(smoothstep(lo, hi, x)');
      expect(emit(handWritten(lit(0), lit(1)))).toContain('smoothstep(0.0, 1.0, x)');
    });
  }

  it('GLSL ES 3.00 takes the helper for a vector module', () => {
    const m: ModuleDecl = {
      consts: [],
      structs: [],
      bindings: [],
      funcs: [
        {
          name: 'k',
          params: [{ name: 'x', type: vec2fT }],
          ret: vec2fT,
          body: [
            {
              s: 'return',
              expr: {
                op: 'call',
                type: vec2fT,
                fn: 'smoothstep',
                args: [
                  { op: 'param', type: vec2fT, name: 'x' },
                  { op: 'param', type: vec2fT, name: 'x' },
                  { op: 'param', type: vec2fT, name: 'x' },
                ],
              },
            },
          ],
        },
      ],
    };
    expect(emitGlslModule(m, 'fragment')).toContain('mix(smoothstep(lo, hi, x)');
  });
});
