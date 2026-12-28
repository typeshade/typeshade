import { describe, expect, it } from 'bun:test';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { packModule } from './pack.js';
import { bothTake } from '../../testing/both-halves.js';

const SCENE = `"use typeshade";

class Scene {
  tint: vec4;
}

declare const scene: uniform<Scene>;
declare const ids: texture_2d<u32>;

export class Varyings {
  position: builtin<"position">;
  uv: location<0, vec2>;
}

export class Picked {
  color: location<0, vec4>;
  id: location<1, u32>;
}

@vertex
export function vs(i: builtin<"vertex_index">): Varyings {
  const uv = vec2(f32((i << 1) & 2), f32(i & 2));
  return { position: vec4(uv * 2. - 1., 0., 1.), uv };
}

function shade(v: Varyings): vec4 {
  if (length(v.uv - 0.5) > 0.5) {
    discard;
  }
  return vec4(v.uv, 0., 1.) * scene.tint;
}

@fragment
export function color(v: Varyings): vec4 {
  return shade(v);
}

@fragment
export function pick(v: Varyings): Picked {
  const id = textureLoad(ids, vec2u(0), 0).x;
  return { color: shade(v), id };
}
`;

const ONE_MAIN = 'Backend emit failed: glsl-es300: the fragment stage has 2 entries (color, pick)';

const scene = () => bothTake(SCENE, { allowedWarnings: [ONE_MAIN] }).result;

const outputsOf = (glsl: string): string[] =>
  glsl.match(/^layout\(location = \d+\) out .*;$/gm) ?? [];

describe('one body with an entry for each set of outputs (#2638)', () => {
  it('emits the body once in WGSL, and both entries call it', () => {
    const { wgsl } = scene();
    expect(wgsl?.match(/^fn shade\(/gm)).toHaveLength(1);
    expect(wgsl?.match(/shade\(v\)/g)).toHaveLength(2);
    expect(wgsl).toContain('fn color(v: Varyings) -> @location(0) vec4<f32>');
    expect(wgsl).toContain('fn pick(v: Varyings) -> Picked');
  });

  it('gives each entry its own GLSL program, with its outputs and the same body', () => {
    const { module } = scene();
    const color = emitGlslStages(module, { fragmentEntry: 'color' });
    const pick = emitGlslStages(module, { fragmentEntry: 'pick' });
    expect(outputsOf(color.fragment)).toEqual(['layout(location = 0) out vec4 _ret;']);
    expect(outputsOf(pick.fragment)).toEqual([
      'layout(location = 0) out vec4 color;',
      'layout(location = 1) out uint id;',
    ]);
    const bodyOf = (glsl: string) => /^vec4 shade\([\s\S]*?^\}/m.exec(glsl)?.[0];
    expect(bodyOf(color.fragment)).toContain('discard;');
    expect(bodyOf(pick.fragment)).toBe(bodyOf(color.fragment));
    expect(pick.vertex).toBe(color.vertex);
  });

  it('declares a texture only in the program whose entry reads it', () => {
    const { module } = scene();
    const declaresIds = (fragmentEntry: string): boolean =>
      emitGlslStages(module, { fragmentEntry }).fragment.includes('uniform usampler2D ids;');
    expect(declaresIds('color')).toBe(false);
    expect(declaresIds('pick')).toBe(true);
  });

  it('gives no GLSL from compile(), which does not choose an entry', () => {
    expect(scene().glsl).toBeUndefined();
  });

  it('lists the bindings of each entry in the manifest', () => {
    const { entries } = packModule(scene().module);
    expect(entries.map((e) => [e.name, e.bindings?.map((b) => b.name)])).toEqual([
      ['vs', []],
      ['color', ['scene']],
      ['pick', ['scene', 'ids']],
    ]);
  });

  it('takes the override values of one program', () => {
    const source = SCENE.replace(
      'declare const ids',
      'declare const quality: override<f32>;\ndeclare const ids',
    ).replace('* scene.tint', '* scene.tint * quality');
    const { module } = bothTake(source, { allowedWarnings: [ONE_MAIN] }).result;
    const { fragment } = emitGlslStages(module, {
      fragmentEntry: 'color',
      overrideValues: { quality: 2 },
    });
    expect(fragment).toContain('#define quality 2.0');
  });

  it('emits the fragment of a file with no vertex entry, and no vertex program', () => {
    const source = SCENE.replace(/@vertex[\s\S]*?\n\}\n/, '');
    const { module } = bothTake(source, { allowedWarnings: [ONE_MAIN] }).result;
    const { vertex, fragment } = emitGlslStages(module, { fragmentEntry: 'color' });
    expect(vertex).not.toContain('main()');
    expect(fragment).toContain('in vec2 uv;');
  });
});
