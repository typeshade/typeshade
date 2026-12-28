// Verifies: Rule 3.4, Rule 11.10, Rule 12.7 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { emitGlslStages } from '../glsl.js';
import { buildGlCompute } from '../../passes/gl-compute.js';
import { reflect } from '../../reflect.js';
import { bothTake } from '../../../testing/both-halves.js';
import { Let, fn, module, vec4, vec4fT } from '../../ir/index.js';
import { builtin, hostBlock, ioStruct, uniformStruct } from '../../sot.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { emitGlslModule } from '../glsl.js';
import { packModule } from '../../../compiler/ts/pack.js';
import { obfuscate } from '../../../emit-prod.js';
import { uninlined } from '../../testing/keep-helpers.js';

const FRAGMENT = (decls: string, body: string): string => `"use typeshade";
${decls}
@fragment export function fs(): vec4 {
${body}
}
`;

const TWO = FRAGMENT(
  `interface P {
  k: vec4;
}
declare const a: uniform<P>;
declare const b: uniform<P>;`,
  '  return a.k + b.k;',
);

const glslOf = (source: string): { fragment: string; entries: ReturnType<typeof entriesOf> } => {
  const { result } = bothTake(source);
  return { fragment: emitGlslStages(result.module).fragment, entries: entriesOf(result.module) };
};
const entriesOf = (m: Parameters<typeof reflect>[0]) =>
  reflect(m).bindGroups.flatMap((g) => g.entries);
const blocksOf = (text: string): string[] =>
  [...text.matchAll(/layout\(std140\) uniform (\w+) \{/gu)].map((m) => m[1]!);

describe('a module-owned uniform<P> is the struct once and one block for each binding (change 0178)', () => {
  it('declares the struct once and a nameless block for each binding', () => {
    const { fragment } = glslOf(TWO);
    expect(fragment.match(/struct P \{/gu)).toHaveLength(1);
    expect(fragment).toContain('layout(std140) uniform a_block_ {\n  P a;\n};');
    expect(fragment).toContain('layout(std140) uniform b_block_ {\n  P b;\n};');
    expect(fragment).toContain('(a.k + b.k)');
    expect(fragment).not.toMatch(/uniform P \{/u);
  });

  it('names the blocks from the bindings, so one name serves both stages', () => {
    const { result } = bothTake(
      FRAGMENT(
        `interface P {
  k: vec4;
}
declare const a: uniform<P>;
@vertex export function vs(): builtin<"position"> {
  return vec4(a.k.x, 0., 0., 1.);
}`,
        '  return a.k;',
      ),
    );
    const { vertex, fragment } = emitGlslStages(result.module);
    expect(blocksOf(vertex)).toEqual(['a_block_']);
    expect(blocksOf(fragment)).toEqual(['a_block_']);
  });

  it('takes a fresh block name where the module declares the stem', () => {
    const { fragment } = glslOf(
      FRAGMENT(
        `interface P {
  k: vec4;
}
const a_block_ = 1.;
declare const a: uniform<P>;`,
        '  return a.k * a_block_;',
      ),
    );
    expect(blocksOf(fragment)).toEqual(['a_block_1']);
  });

  it('gives two authored names that collapse to one stem the same blocks in every order of declaration', () => {
    const order = (first: string, second: string): Map<string, string> => {
      const { entries } = glslOf(
        FRAGMENT(
          `interface P {
  k: vec4;
}
declare const ${first}: uniform<P>;
declare const ${second}: uniform<P>;`,
          '  return x.k + x_.k;',
        ),
      );
      return new Map(entries.map((e) => [e.name, e.glslBlock!]));
    };
    const forward = order('x', 'x_');
    expect(forward.get('x')).toBe('x_block_');
    expect(forward.get('x_')).toBe('x_block_1');
    expect(order('x_', 'x')).toEqual(forward);
  });

  it('reports the block of a struct binding and of a bare binding as glslBlock', () => {
    const { entries } = glslOf(
      FRAGMENT(
        `interface P {
  k: vec4;
}
declare const a: uniform<P>;
declare const t: uniform<f32>;
declare const d: uniform<f64>;`,
        '  return a.k * t * f32(d);',
      ),
    );
    const byName = new Map(entries.map((e) => [e.name, e]));
    expect(byName.get('a')?.glslBlock).toBe('a_block_');
    expect(byName.get('a')?.structName).toBe('P');
    expect(byName.get('t')?.glslBlock).toBe('t_block_');
    expect(byName.get('d')?.glslBlock).toBe('d_block_');
  });

  it('takes a fresh block name where a vertex input has the stem', () => {
    const { result } = bothTake(`"use typeshade";
interface P {
  k: vec4;
}
declare const a: uniform<P>;
@vertex export function vs(a_block_: location<0, vec4>): builtin<"position"> {
  return a_block_ + a.k;
}
@fragment export function fs(): vec4 {
  return a.k;
}
`);
    const { vertex } = emitGlslStages(result.module);
    expect(blocksOf(vertex)).toEqual(['a_block_1']);
    expect(vertex).toMatch(/\bin vec4 a_a_block_;/u);
  });

  it('names the block of a pass program as the plan does', () => {
    const { result } = bothTake(`"use typeshade";
interface P {
  k: f32;
}
declare const cfg: uniform<P>;
declare const out: storage<array<f32>, "read_write">;
@compute([8, 1, 1]) export function cs(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = cfg.k;
}
`);
    const pass = buildGlCompute(result.module, 'cs');
    const planned = reflect(result.module).bindGroups[0]!.entries.find((e) => e.name === 'cfg')!;
    expect<unknown>(pass.uniforms.map((u) => [u.name, u.block])).toEqual([
      ['cfg', planned.glslBlock],
    ]);
    expect(pass.vertex).toContain(`uniform ${planned.glslBlock} {`);
  });

  it('lets a helper take the struct and a copy of the uniform with no twin struct', () => {
    const { result } = bothTake(`"use typeshade";
interface P {
  k: vec4;
}
declare const a: uniform<P>;
function f(x: P): f32 {
  return x.k.y;
}
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(idx: builtin<"vertex_index">): VsOut {
  const x = f32(idx & 1) * 4. - 1.;
  return { pos: vec4(x, 0., 0., 1.), uv: vec2(x, x) };
}
@fragment export function fs(v: VsOut): vec4 {
  const z: P = { k: vec4(0.) };
  const c: P = v.uv.x > 9. ? a : z;
  return vec4(f(c), f(a), 0., 1.);
}
`);
    const fragment = uninlined(() => emitGlslStages(result.module).fragment);
    expect(fragment).toContain('\nP fs_c;\n');
    expect(fragment).toContain('_sel0 = a;');
    expect(fragment).toContain('float f_fs_c() {\n  return fs_c.k.y;');
    expect(fragment).not.toContain('P_value');
  });

  describe('a bare uniform of a type that is a struct on GLSL (issue #3106)', () => {
    const CASES = [
      ['vec2f64', 'DF64Vec2', 'a * f64(2.)', 'b.x'],
      ['vec3f64', 'DF64Vec3', 'a * f64(2.)', 'b.x'],
      ['vec4f64', 'DF64Vec4', 'a * f64(2.)', 'b.x'],
      [
        'mat3x3<f64>',
        'DF64Mat3',
        'a * vec3f64(f64(1.), f64(2.), f64(3.))',
        '(b * vec3f64(f64(1.))).x',
      ],
      [
        'mat4x4<f64>',
        'DF64Mat4',
        'a * vec4f64(f64(1.), f64(2.), f64(3.), f64(4.))',
        '(b * vec4f64(f64(1.))).x',
      ],
    ] as const;

    it.each(CASES)(
      'declares the struct of %s once and one block for each binding',
      (type, struct, use, read) => {
        const { fragment, entries } = glslOf(
          FRAGMENT(
            `declare const a: uniform<${type}>;\ndeclare const b: uniform<${type}>;`,
            `  const p = ${use};\n  return vec4(f32(p.x), f32(${read}), 0., 1.);`,
          ),
        );
        expect(fragment.split(`struct ${struct} {`)).toHaveLength(2);
        expect(fragment).toContain(`layout(std140) uniform a_block_ {\n  ${struct} a;\n};`);
        expect(fragment).toContain(`layout(std140) uniform b_block_ {\n  ${struct} b;\n};`);
        expect(blocksOf(fragment)).toEqual(['a_block_', 'b_block_']);
        expect(entries.filter((e) => e.glslBlock !== undefined).map((e) => e.glslBlock)).toEqual([
          'a_block_',
          'b_block_',
        ]);
      },
    );

    it('gives the manifest the block that the shipped GLSL declares, also under obfuscate()', () => {
      const { result } = bothTake(`"use typeshade";
declare const a: uniform<vec2f64>;
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function fs(): vec4 {
  const p = a * f64(2.);
  return vec4(f32(p.x));
}
`);
      for (const plugins of [[], obfuscate()]) {
        const pack = packModule(result.module, { emit: { plugins } });
        const draw = pack.gl?.draws?.['fs'];
        if (draw === undefined || 'none' in draw) throw new Error(draw?.none ?? 'no draw');
        expect(draw.blocks).toEqual({ a: 'a_block_' });
        expect(draw.fragment.match(/uniform a_block_ ?\{/gu)).toHaveLength(1);
      }
    });
  });

  describe('a struct that is also the block of a host-owned binding (open item, case 2)', () => {
    const VsOut = ioStruct('BlockVsOut', { pos: builtin('position', vec4fT) });
    const vertexOf = (host: 'std140-block' | 'loose', reads: 'both' | 'host' = 'both') => {
      const hosted = hostBlock(
        'P',
        { group: 0, binding: 0, as: 'h' },
        { k: vec4fT },
        { glsl: host, precision: 'highp' },
      );
      const owned = uniformStruct('P', { group: 0, binding: 1, as: 'a' }, { k: vec4fT });
      const entry = fn(
        'vs',
        {},
        () => {
          const sum = Let(
            'sum',
            reads === 'both' ? hosted.field.k.add(owned.field.k) : hosted.field.k,
          );
          return VsOut.construct({ pos: vec4(sum.x, sum.y, sum.z, sum.w) });
        },
        { stage: 'vertex' },
      );
      return module({ uses: [VsOut, hosted, owned], funcs: [entry] });
    };

    it('refuses it, and names the struct and the two bindings', () => {
      expect(() => emitGlslModule(vertexOf('std140-block'), 'vertex')).toThrowError(
        UnsupportedFeatureError,
      );
      expect(() => emitGlslModule(vertexOf('std140-block'), 'vertex')).toThrowError(
        /struct 'P'.*'h'.*'a'/u,
      );
    });

    it('takes a stage that reads only the host-owned one', () => {
      const vertex = emitGlslModule(vertexOf('std140-block', 'host'), 'vertex');
      expect(blocksOf(vertex)).toEqual(['P']);
      expect(vertex).not.toContain('struct P');
    });

    describe('beside a host-owned uniform of the same emulated vector', () => {
      const withHost = (body: string) => {
        const { result } = bothTake(
          FRAGMENT(
            'declare const h: uniform<vec2f64>;\ndeclare const q: uniform<vec2f64>;',
            `  return vec4(f32(${body}));`,
          ),
        );
        const bindings = result.module.bindings.map((b) =>
          b.name === 'h' ? { ...b, owner: 'host' as const } : b,
        );
        return () => emitGlslModule({ ...result.module, bindings }, 'fragment');
      };

      it.each(['h.x', '(h * h).x'])('takes a stage that reads only the host one: %s', (read) => {
        expect(blocksOf(withHost(read)())).toEqual(['DF64Vec2']);
      });

      it.each(['h.x + q.x', '(q * q).x'])(
        'refuses a stage that declares the module-owned one: %s',
        (read) => {
          expect(withHost(read)).toThrowError(/struct 'DF64Vec2'.*'h'.*'q'/u);
        },
      );
    });

    it('reports the struct name as the glslBlock of a host-owned std140-block binding only', () => {
      const entries = entriesOf(vertexOf('std140-block'));
      expect(entries.find((e) => e.name === 'h')?.glslBlock).toBe('P');
      expect(entries.find((e) => e.name === 'a')?.glslBlock).toBe('a_block_');
      expect(entriesOf(vertexOf('loose')).find((e) => e.name === 'h')?.glslBlock).toBeUndefined();
    });
  });
});
