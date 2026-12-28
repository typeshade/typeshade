// Verifies: Rule 8.23.
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { reflect } from '../../core/reflect.js';
import { buildGlCompute } from '../../core/passes/gl-compute.js';
import { hostFace } from './host-face.js';
import { packModule } from './pack.js';
import { layoutEntry } from '../../runtime/program/layout-entry.js';

const binding = (args: string): string => `declare const density: texture_storage_3d<${args}>;`;

const WRITE = binding('"rgba16float", "write"');

const compute = (declarations: string, body: string): string => `"use typeshade";
${declarations}
@compute([4])
export function fill(id: builtin<"global_invocation_id">): void {
${body}
}
`;

const T = 'texture_storage_3d<"rgba16float", "write">';

describe('texture_storage_3d (change 0226, Rules 8.23 and 11.11)', () => {
  it('stores with a vec3u and a vec3i, and measures a vec3u, in both halves', () => {
    const source = compute(
      WRITE,
      `  textureStore(density, id, vec4(1.));
  textureStore(density, vec3i(id), vec4(1.));
  const size = textureDimensions(density);
  textureStore(density, size, vec4(0.));`,
    );
    const halves = bothTake(source);
    expect(halves.result.wgsl).toContain(
      '@group(0) @binding(0) var density: texture_storage_3d<rgba16float, write>;',
    );
    expect(halves.result.wgsl).toContain('textureStore(density, id, vec4<f32>(1.0));');
    expect(halves.result.wgsl).toContain('textureStore(density, vec3<i32>(id), vec4<f32>(1.0));');
    expect(halves.result.wgsl).toContain('textureDimensions(density)');
    expect(halves.hover('density')).toContain('texture_storage_3d<rgba16float, write>');
    expect(halves.hover('size')).toContain('const size: vec3u');
    expect(halves.hover('textureStore')).toContain('texture_storage_3d<rgba16float, write>');
    expect(halves.hover('texture_storage_3d')).toContain('A 3D storage texture');
  });

  it('loads and stores one r32float volume bound read_write', () => {
    const halves = bothTake(
      compute(
        binding('"r32float", "read_write"'),
        `  const seen = textureLoad(density, vec3i(id));
  textureStore(density, id, seen);`,
      ),
    );
    expect(halves.result.wgsl).toContain('textureLoad(density, vec3<i32>(id))');
    expect(halves.hover('seen')).toContain('const seen: vec4');
  });

  it('takes "write" as the access when none is written, and passes to a helper', () => {
    const halves = bothTake(
      compute(
        `${binding('"rgba16float"')}
function put(volume: ${T}, at: vec3u): void {
  textureStore(volume, at, vec4(1.));
}`,
        '  put(density, id);',
      ),
    );
    expect(halves.result.wgsl).toContain('texture_storage_3d<rgba16float, write>');
  });

  it('reflects the view dimension 3d, which the bind group layout takes', () => {
    const { result } = bothTake(compute(WRITE, '  textureStore(density, id, vec4(1.));'));
    const entry = reflect(result.module!).bindGroups[0]!.entries[0]!;
    expect(entry).toMatchObject({ textureDim: '3d', storageFormat: 'rgba16float' });
    const packed = packModule(result.module!, { console: false }).bindings[0]!;
    expect(layoutEntry(packed, 4)).toEqual({
      binding: 0,
      visibility: 4,
      storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
    });
  });

  it('is a memory root of the WebGL2 pass program, the three coordinates in bounds', () => {
    const { result } = bothTake(
      compute(
        binding('"r32float", "read_write"'),
        `  const size = textureDimensions(density);
  textureStore(density, id, textureLoad(density, id) + vec4(f32(size.z)));`,
      ),
    );
    const program = buildGlCompute(result.module!, 'fill');
    expect(program.storageTextures).toMatchObject([
      { name: 'density', format: 'r32float', access: 'read_write', dim: '3d' },
    ]);
    expect(program.roots.map((r) => r.name)).toContain('density');
    expect(program.vertex).toContain('ivec3');
    expect(program.vertex).not.toContain('textureSize');
  });

  it('refuses a store with a vec2 in both halves', () => {
    const halves = bothHalves(compute(WRITE, '  textureStore(density, id.xy, vec4(1.));'));
    const text = `typeshade TS8041: textureStore on a ${T} takes a vec3 coordinate; got vec2u.`;
    expect(halves.compiler).toEqual([text]);
    expect(halves.editor).toContain(text);
  });

  it('refuses a store with a layer', () => {
    bothRefuse(
      compute(WRITE, '  textureStore(density, id.xy, 0, vec4(1.));'),
      'TS8019',
      `textureStore on a ${T} expects 3 argument(s), got 4.`,
    );
  });

  it('refuses textureNumLayers, which a volume does not have', () => {
    bothRefuse(
      compute(WRITE, '  const n = textureNumLayers(density);'),
      'TS8003',
      `textureNumLayers needs a texture_storage_2d_array; "${T}" has no layers: textureDimensions(t).z is its slice count.`,
    );
  });

  it('refuses a level on textureDimensions', () => {
    bothRefuse(
      compute(WRITE, '  const n = textureDimensions(density, 0);'),
      'TS8019',
      `textureDimensions on a ${T} takes the texture alone: a storage texture has one mip level, so there is no level to ask for.`,
    );
  });

  it('refuses a load of a write-only volume', () => {
    bothRefuse(
      compute(WRITE, '  const n = textureLoad(density, id);'),
      'TS8003',
      `"${T}" is write-only, so textureLoad cannot read it. Declare it "read" to read it, or "read_write" to do both — which only "r32uint", "r32sint" and "r32float" allow, so a format outside those takes a second binding over the same texture.`,
    );
  });

  it('refuses a sample, which a storage texture does not take', () => {
    bothRefuse(
      compute(
        `${WRITE}\ndeclare const smp: sampler;`,
        '  const n = textureSampleLevel(density, smp, vec3(0.), 0.);',
      ),
      'TS8003',
      `textureSampleLevel takes a sampled texture; "${T}" is a storage texture, which is read and written by texel coordinate with textureLoad and textureStore and has no sampler.`,
    );
  });

  it('refuses a format a device does not load and store through one binding', () => {
    bothRefuse(
      compute(binding('"rgba8unorm", "read_write"'), ''),
      'TS8002',
      `"rgba8unorm" cannot be read_write. A device stores AND loads through the same binding only at "r32uint", "r32sint", "r32float"; every other format is "write" or "read", one at a time. Take two bindings over the same texture if this one has to be both.`,
    );
  });

  it('refuses a read of bgra8unorm', () => {
    bothRefuse(
      compute(binding('"bgra8unorm", "read"'), ''),
      'TS8002',
      `"bgra8unorm" is "write" only. A device that requested "bgra8unorm-storage" stores to it and does not load from it, so "read" is refused at the bind group whatever Tint says about the module. Write to it and read the same texture through a sampled binding.`,
    );
  });

  it('refuses a write in a vertex entry', () => {
    bothRefuse(
      `"use typeshade";
${WRITE}
@vertex
export function vs(): builtin<"position"> {
  textureStore(density, vec3i(0), vec4(1.));
  return vec4(0.);
}
`,
      'TS8099',
      '"textureStore" is only valid in a fragment or compute shader; "vs" is a vertex entry. WGSL allows a texture write in a fragment or compute stage only.',
    );
  });

  it('names the 3D binding as the one a store into a texture_3d needs', () => {
    bothRefuse(
      compute('declare const t: texture_3d<f32>;', '  textureStore(t, id, vec4(1.));'),
      'TS8003',
      'textureStore writes a storage texture; "texture_3d<f32>" is a sampled texture, which is read through a sampler and never written. Declare the binding as texture_storage_3d<"rgba8unorm", "write"> (or whichever format) to write to it.',
    );
  });
});

describe('a kernel function with a 3D storage texture (change 0226, Rule 8.23)', () => {
  const refusal =
    '"volume" is a texture_storage_3d, and a 3D storage texture as a parameter of the kernel function "splat" is not supported yet (Rule 8.23): a call of it can run on the CPU, which holds 2D textures only. Use it in a @compute entry, through a "declare const" binding.';
  const kernels = {
    'beside an array': `"use typeshade";
export function splat(volume: ${T}, xs: array<f32>): void {
  for (let i = 0; i < xs.length; i++) textureStore(volume, vec3i(i32(i), 0, 0), vec4(xs[i]));
}
`,
    'beside a Set': `"use typeshade";
export function splat(volume: ${T}, seen: Set<u32>): void {
  for (let i = 0; i < 4; i++) seen.add(u32(i));
}
`,
    'that makes the array it returns': `"use typeshade";
export function splat(volume: ${T}, n: u32): array<f32> {
  const out = new Float32Array(n);
  for (let i = 0; i < out.length; i++) out[i] = 1.;
  return out;
}
`,
  };

  for (const [shape, source] of Object.entries(kernels))
    it(`is refused in both halves, ${shape}`, () => {
      bothRefuse(source, 'TS8099', refusal);
      const face = hostFace(source, { fileName: 'a.shade.ts' });
      expect(face.diagnostics.map((d) => d.message)).toContain(refusal);
      expect(face.exports).toBeUndefined();
    });

  it('is no kernel function with the texture alone, so nothing refuses it', () => {
    const { result } = bothTake(`"use typeshade";
export function paint(volume: ${T}): void {
  textureStore(volume, vec3i(0), vec4(1.));
}
`);
    expect(result.module!.funcs.map((f) => f.kernel === true)).toEqual([false]);
  });
});

describe('texture_storage_1d (change 0226)', () => {
  const remedy = 'Use a texture_storage_2d of height 1, or a storage array.';

  it('is refused as not supported yet in a declare, once', () => {
    bothRefuse(
      compute('declare const d: texture_storage_1d<"rgba16float", "write">;', ''),
      'TS8099',
      `declare "d" is a texture_storage_1d, which is not supported yet. ${remedy}`,
    );
  });

  it('is refused as not supported yet on a parameter, a local and a field', () => {
    const sources = [
      `"use typeshade";
export function h(t: texture_storage_1d<"rgba16float", "write">, xs: array<f32>): void {
  for (let i = 0; i < xs.length; i++) xs[i] = 1.;
}
`,
      compute('', '  let x: texture_storage_1d<"rgba16float">;'),
      compute('class A { t: texture_storage_1d<"rgba16float"> }', ''),
    ];
    for (const source of sources)
      bothRefuse(source, 'TS8002', `"texture_storage_1d" is not supported yet. ${remedy}`);
  });
});

describe('what a wrong program with a storage texture is told (change 0226, Rules 2.1 and 12.7)', () => {
  const vertex = (declaration: string, call: string): string => `"use typeshade";
${declaration}
@vertex
export function vs(): builtin<"position"> {
  const size = ${call};
  return vec4(0.);
}
`;

  it('names the call as it is written, not by its internal name, in a vertex entry', () => {
    const reads = (op: string): string =>
      `"${op}" is only valid in a fragment or compute shader; "vs" is a vertex entry. A storage texture declared "read_write" must not be reached from a vertex stage at all, so reading or measuring one there is refused with writing it. (A "write" one refuses the read itself, whatever the stage.)`;
    bothRefuse(vertex(WRITE, 'textureDimensions(density)'), 'TS8099', reads('textureDimensions'));
    bothRefuse(
      vertex(
        'declare const a: texture_storage_2d_array<"r32float", "read_write">;',
        'textureNumLayers(a)',
      ),
      'TS8099',
      reads('textureNumLayers'),
    );
  });

  for (const [dim, coordinate, got] of [
    ['2d', 'id', 'takes a vec2 coordinate; got vec3u.'],
    ['2d_array', 'id, 0', 'takes a vec2 coordinate; got vec3u.'],
    ['3d', 'id.xy', 'takes a vec3 coordinate; got vec2u.'],
  ] as const) {
    const type = `texture_storage_${dim}<"rgba16float", "write">`;
    for (const texel of ['vec4(1.)', 'vec4u(1)', '1.'])
      it(`says a wrong coordinate once on ${dim}, with the texel ${texel}`, () => {
        bothRefuse(
          compute(`declare const t: ${type};`, `  textureStore(t, ${coordinate}, ${texel});`),
          'TS8041',
          `textureStore on a ${type} ${got}`,
        );
      });
  }

  it('keeps the error of another argument beside a layer it refuses', () => {
    const { compiler, editor } = bothHalves(
      compute(
        'declare const t: texture_storage_2d_array<"rgba16float", "write">;',
        '  textureStore(t, id.xy, 1.5, 1.);',
      ),
    );
    expect(compiler).toEqual([expect.stringContaining('got 1.5')]);
    expect(editor).toEqual([
      expect.stringContaining('got 1.5'),
      expect.stringMatching(/^typescript 2345: .*'vec4'/),
    ]);
  });

  for (const name of ['texture_storage_2d', 'texture_storage_2d_array', 'texture_storage_3d']) {
    const sentence = `${name}<Format, Access> needs a texel format written as a string, one of "`;
    for (const [position, source] of Object.entries({
      'in a declare': `"use typeshade";\ndeclare const v: ${name};\n`,
      'on a parameter': `"use typeshade";\nfunction f(p: ${name}): void {}\n`,
      'behind an alias': `"use typeshade";\ntype V = ${name};\nfunction f(p: V): void {}\n`,
    }))
      it(`says ${name} needs a format ${position}, and suggests no other name`, () => {
        const { compiler, editor } = bothHalves(source);
        expect(compiler).toEqual([expect.stringContaining(`typeshade TS8002: ${sentence}`)]);
        expect(compiler[0]).not.toContain('Did you mean');
        expect(editor).toContain(compiler[0]!);
      });
  }

  for (const [dim, coordinate, advice] of [
    [
      '2d',
      'vec2u(i % 4)',
      ' Store at vec2u(i % W, i / W), with the same W at every store to the texture.',
    ],
    ['3d', 'vec3u(i % 4)', ''],
  ] as const)
    it(`gives a kernel loop that stores into a ${dim} storage texture true advice`, () => {
      const sentence = `This loop runs on the CPU because line 4 stores into "density" at a texel two iterations can share.${advice}`;
      const { result, editor } = bothHalves(`"use typeshade";
declare const density: texture_storage_${dim}<"r32float", "write">;
export function fill(a: array<f32>): void {
  for (let i: u32 = 0; i < a.length; i++) textureStore(density, ${coordinate}, vec4(a[i]));
}
`);
      expect(result.diagnostics.map((d) => d.message)).toContain(sentence);
      expect(editor).toEqual([`typeshade TS8070: ${sentence}`]);
    });
});
