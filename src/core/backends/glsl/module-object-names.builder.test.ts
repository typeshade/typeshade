import { describe, expect, it } from 'bun:test';
import type { EmitPlugin } from '../../emit.js';
import {
  f32,
  f32T,
  fn,
  If,
  Let,
  Loop,
  module,
  type ModuleDecl,
  Return,
  Var,
  vec4,
} from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { hostBlock, hostUniform } from '../../sot.js';
import { emitGlslModule } from '../glsl.js';

const gain = hostUniform('gain', f32T, { group: 0, binding: 0 });

const entry = (value: () => ReturnType<typeof f32>) =>
  fn('fs_main', {}, () => vec4(value(), 0, 0, 1), {
    stage: 'fragment',
    retAttr: '@location(0)',
  });

describe('a builder module on GLSL ES 3.00 (issue 2628)', () => {
  it('keeps the parameter name that a raw statement spells', () => {
    const h = fn('h', { gain: f32T }, f32T, (_p, b) => {
      const r = Var('r', f32(0));
      b.raw({ glsl: 'r = gain * 2.0;', wgsl: 'r = gain * 2.0;' });
      return r;
    });
    const glsl = emitGlslModule(
      module({ uses: [gain], funcs: [h, entry(() => h(f32(3)))] }),
      'fragment',
    );
    expect(glsl).toContain('float h(float gain) {');
    expect(glsl).toContain('r = gain * 2.0;');
  });

  it('keeps a read of the module object before a local takes its name', () => {
    const h = fn('h', { v: f32T }, f32T, (p) => {
      const x = Let('x', gain.node.mul(2));
      const own = Var('gain', p.v);
      Loop(40, () => {
        own.assign(own.mul(1.5).add(x));
        If(own.gt(500), () => {
          Return(own);
        });
      });
      return own.add(x);
    });
    const glsl = emitGlslModule(
      module({ uses: [gain], funcs: [h, entry(() => h(f32(3)))] }),
      'fragment',
    );
    expect(glsl).toMatch(/float x = \(\w+\.gain \* 2\.0\);|float x = \(gain \* 2\.0\);/);
    expect(glsl).toContain('float gain_ = v;');
  });

  it('keeps a read of the module object after a block whose local has its name', () => {
    const h = fn('h', { v: f32T }, f32T, (p) => {
      const s = Var('s', f32(0));
      If(p.v.gt(0), () => {
        const own = Var('A', p.v);
        own.assign(own.add(1));
        s.assign(own.mul(own));
      });
      return s.add(p.v);
    });
    const built = module({ uses: [], funcs: [h, entry(() => h(f32(3)))] });
    const read = { op: 'varref', type: f32T, name: 'A' } as const;
    const m: ModuleDecl = {
      ...built,
      vars: [
        {
          name: 'A',
          space: 'private',
          type: f32T,
          init: { op: 'lit', type: f32T, value: 7 },
        },
      ],
      funcs: built.funcs.map((f) =>
        f.name !== 'h'
          ? f
          : {
              ...f,
              body: f.body.map((s) =>
                s.s === 'return' && s.expr
                  ? {
                      ...s,
                      expr: {
                        op: 'binop',
                        type: f32T,
                        bop: '+',
                        a: s.expr,
                        b: read,
                      },
                    }
                  : s,
              ),
            },
      ) as ModuleDecl['funcs'],
    };
    let lowered: ModuleDecl | undefined;
    const capture: EmitPlugin = {
      name: 'capture',
      transformIR: (x) => (lowered = x),
    };
    emitGlslModule(m, 'fragment', { plugins: [capture] });
    const value = compileModule(lowered!, { precision: 'f32' }).fns['fs_main']!() as number[];
    expect(value[0]).toBe(26);
  });

  it('frees the name of a field of a loose host block', () => {
    const cam = hostBlock(
      'Cam',
      { group: 0, binding: 0, as: 'u_cam' },
      { fade: f32T, mix2: f32T },
      { glsl: 'loose' },
    );
    const h = fn('h', { fade: f32T }, f32T, (p) => {
      const s = Var('s', p.fade);
      Loop(40, () => {
        s.assign(s.mul(1.5).add(cam.field.fade));
        If(s.gt(500), () => {
          Return(s);
        });
      });
      return s.add(p.fade);
    });
    const glsl = emitGlslModule(
      module({ uses: [cam], funcs: [h, entry(() => h(f32(3)))] }),
      'fragment',
    );
    expect(glsl).toContain('uniform float fade;');
    expect(glsl).toContain('float s = fade_;');
    expect(glsl).toMatch(/float \w+ = fade;/);
  });
});
