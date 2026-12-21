// Verifies: Rule 10.2 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  module,
  fn,
  vec4,
  f32T,
  f64T,
  arrayT,
  type Capability,
  type DeclarableCapability,
  type ModuleDecl,
} from '../ir/index.js';
import { emitModule, wgslBackend } from './wgsl.js';
import { emitGlslModule, glslEs300Backend } from './glsl.js';
import { UnsupportedFeatureError } from '../backend.js';
import { reflect } from '../reflect.js';
import { emitModuleWithReflection } from '../emit-reflection.js';
import { fp64Lower } from '../passes/fp64-lower.js';

const fragMod = (enables?: readonly DeclarableCapability[]): ModuleDecl =>
  module({
    enables,
    funcs: [
      fn('fs_probe', {}, () => vec4(1, 0, 0, 1), { stage: 'fragment', retAttr: '@location(0)' }),
    ],
  });

const requiredFeaturesOf = (m: ModuleDecl): readonly Capability[] => reflect(m).requiredFeatures;

describe('X-GIS #1670 — WebGL2 extension profile surface (fail-before)', () => {
  it('GLSL accepts a host-side cap and emits byte-identically to the enables-free module', () => {
    const base = emitGlslModule(fragMod(), 'fragment');
    expect(emitGlslModule(fragMod(['floatRenderTarget']), 'fragment')).toBe(base);
    expect(emitGlslModule(fragMod(['float32Blend']), 'fragment')).toBe(base);
    expect(emitGlslModule(fragMod(['float32Filterable']), 'fragment')).toBe(base);
    expect(
      emitGlslModule(
        fragMod(['floatRenderTarget', 'float32Blend', 'float32Filterable']),
        'fragment',
      ),
    ).toBe(base);
    expect(emitGlslModule(fragMod(['floatRenderTarget']), 'fragment')).not.toContain('#extension');
  });

  it('WGSL accepts a host-side cap without adding an enable directive', () => {
    const base = emitModule(fragMod());
    const withCap = emitModule(fragMod(['floatRenderTarget']));
    expect(withCap).not.toContain('enable ');
    expect(withCap).toBe(base);
    expect(emitModule(fragMod(['float32Blend', 'float32Filterable']))).toBe(base);
  });

  it('GLSL emits `#extension <NAME> : require` at header line index 1, after #version', () => {
    const lines = emitGlslModule(fragMod(['multiview']), 'fragment').split('\n');
    expect(lines[0]).toBe('#version 300 es');
    expect(lines[1]).toMatch(/^#extension GL_[A-Za-z0-9_]+ : require$/);
    expect(lines[2]).toBe('precision highp float;');
    expect(lines[3]).toBe('precision highp int;');
    expect(emitGlslModule(fragMod(['multiview']), 'fragment').match(/^#extension /gm)).toHaveLength(
      1,
    );
  });

  it('reflect() reports requiredFeatures — present-and-populated, and present-but-EMPTY', () => {
    expect(requiredFeaturesOf(fragMod(['floatRenderTarget']))).toEqual(
      expect.arrayContaining(['floatRenderTarget']),
    );
    expect(requiredFeaturesOf(fragMod())).toEqual([]);
    expect(requiredFeaturesOf(fragMod([]))).toEqual([]);
  });

  it('fp64Lower carries `enables` through the f64 rebuild', () => {
    const authored = module({
      enables: ['f16'],
      funcs: [fn('k', { a: f64T, b: f64T }, (p) => p.a.add(p.b))],
    });
    const lowered = fp64Lower(authored);
    expect(lowered).not.toBe(authored);
    expect(lowered.enables).toEqual(['f16']);
  });

  it('GLSL still fails closed on f16 with SD0030 naming the cap', () => {
    expect(() => emitGlslModule(fragMod(['f16']), 'fragment')).toThrow(UnsupportedFeatureError);
    let caught: unknown;
    try {
      emitGlslModule(fragMod(['f16']), 'fragment');
    } catch (e) {
      caught = e;
    }
    expect((caught as { code?: string }).code).toBe('SD0030');
    expect((caught as { message?: string }).message).toContain('f16');
    expect(() => emitGlslModule(fragMod(['subgroups']), 'fragment')).not.toThrow();
    expect(emitGlslModule(fragMod(['subgroups']), 'fragment')).not.toContain('subgroups');
  });

  it('enables absent vs enables:[] emits byte-identically on WGSL and GLSL', () => {
    expect(emitModule(fragMod([]))).toBe(emitModule(fragMod()));
    expect(emitGlslModule(fragMod([]), 'fragment')).toBe(emitGlslModule(fragMod(), 'fragment'));
    expect(
      emitGlslModule(fragMod(), 'fragment').startsWith(
        '#version 300 es\nprecision highp float;\nprecision highp int;\n\n',
      ),
    ).toBe(true);
    expect(emitGlslModule(fragMod(), 'fragment')).not.toContain('#extension');
  });

  it('module() carries an explicit empty enables list and omits the key when none is given', () => {
    expect(fragMod([]).enables).toEqual([]);
    expect('enables' in fragMod()).toBe(false);
  });

  it('WGSL still emits `enable f16;` ahead of the declarations', () => {
    expect(emitModule(fragMod(['f16'])).startsWith('enable f16;\n\n')).toBe(true);
  });

  it('the GLSL and WGSL capProfiles are pinned row-for-row (incl. the hostFeature column)', () => {
    expect(glslEs300Backend.capProfile).toEqual({
      floatRenderTarget: { hostFeature: 'EXT_color_buffer_float' },
      subgroups: {},
      float32Blend: { hostFeature: 'EXT_float_blend' },
      float32Filterable: { hostFeature: 'OES_texture_float_linear' },
      multiview: { directive: 'GL_OVR_multiview2', hostFeature: 'OVR_multiview2' },
    });
    expect(wgslBackend.capProfile).toEqual({
      storageBuffer: {},
      compute: {},
      storageTexture: {},
      bgra8unormStorage: { hostFeature: 'bgra8unorm-storage' },
      packed4x8Dot: {},
      atomicVec2uMinMax: { directive: 'atomic_vec2u_min_max', hostFeature: 'atomic-vec2u-min-max' },
      texture1d: {},
      textureCubeArray: {},
      textureGather: {},
      msaaTextureLoad: {},
      f16: { directive: 'f16', hostFeature: 'shader-f16' },
      subgroups: { directive: 'subgroups', hostFeature: 'subgroups' },
      clipDistances: { directive: 'clip_distances', hostFeature: 'clip-distances' },
      primitiveIndex: { directive: 'primitive_index', hostFeature: 'primitive-index' },
      dualSourceBlending: {
        directive: 'dual_source_blending',
        hostFeature: 'dual-source-blending',
      },
      floatRenderTarget: {},
      float32Blend: { hostFeature: 'float32-blendable' },
      float32Filterable: { hostFeature: 'float32-filterable' },
    });
  });

  it('WGSL fails closed on multiview, naming the cap', () => {
    expect(() => emitModule(fragMod(['multiview']))).toThrow(/multiview/);
  });

  it('a repeated cap emits exactly ONE #extension line', () => {
    const glsl = emitGlslModule(fragMod(['multiview', 'multiview']), 'fragment');
    expect(glsl).toContain('#extension GL_OVR_multiview2 : require');
    expect(glsl.match(/^#extension /gm) ?? []).toHaveLength(1);
  });

  const storageF16Mod = (): ModuleDecl =>
    module({
      enables: ['f16'],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'buf',
          space: 'storage' as const,
          access: 'read' as const,
          type: arrayT(f32T),
        },
      ],
      funcs: [fn('k', { x: f32T }, f32T, (p, b) => b.ret(p.x.mul(2)))],
    });

  it('reflect() unions the DERIVED and DECLARED caps, sorted', () => {
    expect(requiredFeaturesOf(storageF16Mod())).toEqual(['f16', 'storageBuffer']);
  });

  it('declaring float32Blend also requires floatRenderTarget', () => {
    expect(requiredFeaturesOf(fragMod(['float32Blend']))).toEqual([
      'float32Blend',
      'floatRenderTarget',
    ]);
  });

  it('an f64 module keeps its declared cap in BOTH halves of emitModuleWithReflection', () => {
    const m = module({
      enables: ['f16'],
      funcs: [fn('k', { a: f64T, b: f64T }, (p) => p.a.add(p.b))],
    });
    const { code, reflection } = emitModuleWithReflection(m, wgslBackend);
    expect(reflection.requiredFeatures).toContain('f16');
    expect(code.startsWith('enable f16;')).toBe(true);
  });

  it('a mis-spelled cap id is a COMPILE error, not a silent no-op', () => {
    module({
      funcs: [],
      // @ts-expect-error wrong case
      enables: ['floatrendertarget'],
    });
    module({
      funcs: [],
      // @ts-expect-error wrong hump
      enables: ['multiView'],
    });
  });

  it('a DERIVED resource cap cannot be declared in enables', () => {
    module({
      funcs: [],
      // @ts-expect-error derived cap
      enables: ['storageBuffer'],
    });
    module({
      funcs: [],
      // @ts-expect-error derived cap
      enables: ['compute'],
    });
    module({
      funcs: [],
      // @ts-expect-error derived cap
      enables: ['msaaTextureLoad'],
    });
  });

  const AUTHORING = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../../AUTHORING.md'),
    'utf8',
  );
  const ALL_CAPS: readonly Capability[] = [
    'storageBuffer',
    'compute',
    'msaaTextureLoad',
    'f16',
    'subgroups',
    'clipDistances',
    'primitiveIndex',
    'dualSourceBlending',
    'floatRenderTarget',
    'float32Blend',
    'float32Filterable',
    'multiview',
  ];

  it('the capabilities guide page names every capability id and every profile string', () => {
    const start = AUTHORING.indexOf('\n## Capabilities');
    expect(
      start,
      "AUTHORING.md has no '## Capabilities' section: the ratchet lost its anchor",
    ).toBeGreaterThan(-1);
    const rest = AUTHORING.slice(start + 1);
    const end = rest.indexOf('\n## ');
    const section = end === -1 ? rest : rest.slice(0, end);
    expect(section.length).toBeGreaterThan(200);

    for (const cap of ALL_CAPS)
      expect(section, `the capabilities page never mentions '${cap}'`).toContain(cap);

    for (const be of [glslEs300Backend, wgslBackend]) {
      for (const [cap, row] of Object.entries(be.capProfile)) {
        for (const s of [row?.directive, row?.hostFeature]) {
          if (s === undefined) continue;
          expect(
            section,
            `the capabilities page never mentions '${s}' (${be.id} ${cap})`,
          ).toContain(s);
        }
      }
    }
  });
});
