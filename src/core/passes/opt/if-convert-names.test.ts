import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import type { Expr, ModuleDecl, ShaderType, Stmt } from '../../ir/index.js';
import { boolT, f32T } from '../../ir/types.js';
import { ifConvert } from './if-convert.js';

const SOURCE = `"use typeshade";
let _ifc0: f32 = 5.;
@fragment export function fs(p: builtin<"position">): vec4 {
  let a: f32 = 0.;
  let b: f32 = 0.;
  if (sin(p.x) > cos(p.y) * 0.3) { a = p.x; b = p.y; } else { a = p.y; b = p.x; }
  _ifc0 = _ifc0 + 1.; return vec4(a, b, _ifc0, 1.);
}
`;

const HELPER_SOURCE = `"use typeshade";
function _ifc0(x: f32): f32 {
  let s: f32 = 0.;
  for (let i: i32 = 0; i < 100; i++) { s = s + sin(x * f32(i)) * cos(s + x); s = s * 0.5 + tan(s); }
  return s;
}
@fragment export function fs(p: builtin<"position">): vec4 {
  let a: f32 = 0.;
  let b: f32 = 0.;
  if (sin(p.x) > cos(p.y) * 0.3) { a = p.x; b = p.y; } else { a = p.y; b = p.x; }
  return vec4(a, b, _ifc0(p.x), 1.);
}
`;

const v = (name: string, type: ShaderType = f32T): Expr => ({ op: 'varref', type, name });
const p = (name: string): Expr => ({ op: 'param', type: f32T, name });
const set = (name: string, expr: Expr): Stmt => ({ s: 'assign', target: v(name), expr });

const moduleWith = (extra: Partial<ModuleDecl>): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs: [
    {
      name: 'f',
      params: [
        { name: 'a', type: f32T },
        { name: 'b', type: f32T },
      ],
      ret: f32T,
      body: [
        { s: 'var', name: 'x', type: f32T, init: p('a') },
        { s: 'var', name: 'y', type: f32T, init: p('b') },
        {
          s: 'if',
          arms: [
            {
              cond: { op: 'compare', type: boolT, cop: '>', a: p('a'), b: p('b') },
              body: [set('x', p('b')), set('y', p('a'))],
            },
          ],
          elseBody: [set('x', p('a')), set('y', p('b'))],
        },
        { s: 'return', expr: v('x') },
      ],
    },
  ],
  ...extra,
});

const temporaries = (m: ModuleDecl): string[] =>
  [...JSON.stringify(m.funcs[0]!.body).matchAll(/"name":"(_ifc\d+)"/g)].map((x) => x[1]!);

describe('ifConvert temporary names', () => {
  it('does not hide a module variable named like the temporary', () => {
    const halves = bothTake(SOURCE);
    const wgsl = halves.result.wgsl!;
    expect(wgsl).not.toContain('let _ifc0');
    expect(wgsl).toContain('let _ifc1 = (sin(p.x)');
    expect(wgsl).toContain('_ifc0 = (_ifc0 + 1.0);');
    expect(halves.result.glsl!.fragment).not.toContain('bool _ifc0');
    expect(halves.result.glsl!.fragment).toContain('bool _ifc1 =');
  });

  it('does not hide a helper function named like the temporary', () => {
    const halves = bothTake(HELPER_SOURCE);
    const wgsl = halves.result.wgsl!;
    expect(wgsl).not.toContain('let _ifc0');
    expect(wgsl).toContain('_ifc0(p.x)');
    expect(wgsl).toContain('let _ifc1 = (sin(p.x)');
  });

  it('skips a name that an extern spells', () => {
    const out = ifConvert(
      moduleWith({ externs: [{ name: 'gain', type: f32T, spelling: { wgsl: '_ifc0' } }] }),
    );
    expect(temporaries(out)).not.toContain('_ifc0');
    expect(temporaries(out).length).toBeGreaterThan(0);
  });

  it('keeps _ifc0 where nothing collides', () => {
    expect(new Set(temporaries(ifConvert(moduleWith({}))))).toEqual(new Set(['_ifc0']));
  });

  it.each([
    ['a struct', { structs: [{ name: '_ifc0', fields: [] }] }],
    ['an override', { overrides: [{ name: '_ifc0', type: f32T }] }],
    ['an extern', { externs: [{ name: '_ifc0', type: f32T }] }],
    ['a module variable', { vars: [{ name: '_ifc0', type: f32T, space: 'private' }] }],
  ])('skips a name that %s declares', (_label, extra) => {
    const out = ifConvert(moduleWith(extra as unknown as Partial<ModuleDecl>));
    expect(temporaries(out)).not.toContain('_ifc0');
    expect(temporaries(out).length).toBeGreaterThan(0);
  });
});
