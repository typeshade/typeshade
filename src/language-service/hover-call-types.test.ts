import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const URI = 'a.shade.ts';

function read(source: string) {
  const halves = bothTake(source);
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, source);
  const offsetOf = (needle: string): number => {
    const offset = source.indexOf(needle);
    if (offset < 0) throw new Error(`"${needle}" is not in the source`);
    return offset;
  };
  const line = (needle: string): string =>
    (service.getHover(URI, service.positionAt(URI, offsetOf(needle)))?.contents ?? '').split(
      '\n',
    )[1] ?? '';
  const signature = (needle: string): string | undefined => {
    const inside = offsetOf(needle) + needle.length;
    const help = service.getSignatureHelp(URI, service.positionAt(URI, inside));
    return help?.signatures[help.activeSignature]?.label;
  };
  return { halves, line, signature };
}

const COMPUTE = (body: string): string =>
  `"use typeshade";
declare const out: storage<array<f32>>;
@compute([1]) export function main(): void {
${body}
}
`;

const FRAGMENT = (body: string): string =>
  `"use typeshade";
declare const plain: texture_2d<f32>;
declare const layered: texture_2d_array<f32>;
declare const shadows: texture_depth_2d_array;
declare const smp: sampler;
declare const cmp: sampler_comparison;
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;

describe('the type a call gives its literal argument (Rule 12.7)', () => {
  const lanes = read(
    COMPUTE(`  const a = subgroupBroadcast(1., 0);
  const b = subgroupShuffle(2., 1);
  const c = subgroupShuffle(3., select(2, select(0, 1, false), true));
  out[0] = a + b + c;`),
  );

  it('is u32 for a lane, as the emitted WGSL writes it', () => {
    expect(lanes.halves.result.wgsl).toContain('subgroupBroadcast(1.0, 0u)');
    expect(lanes.halves.result.wgsl).toContain('subgroupShuffle(2.0, 1u)');
    const broadcast = 'function subgroupBroadcast(value: f32, sourceLaneIndex: u32): f32';
    expect(lanes.line('subgroupBroadcast(1')).toBe(broadcast);
    expect(lanes.signature('subgroupBroadcast(1., 0')).toBe(broadcast.slice('function '.length));
    expect(lanes.line('subgroupShuffle(2')).toBe(
      'function subgroupShuffle(value: f32, sourceLaneIndex: u32): f32',
    );
  });

  it('is u32 for each arm of a select that the call gives its type', () => {
    const arms = 'function select(falseValue: u32, trueValue: u32, cond: bool): u32';
    expect(lanes.line('select(2')).toBe(arms);
    expect(lanes.line('select(0')).toBe(arms);
  });

  const textures = read(
    FRAGMENT(`  const a = textureSample(layered, smp, uv, 1);
  const c = textureLoad(layered, vec2i(0, 0), 2, 3);
  const d = textureDimensions(plain, 0);
  const e = textureSampleCompare(shadows, cmp, uv, 1, 0.5);
  return a + c * f32(d.x) * e;`),
  );

  it.each([
    [
      'textureSample(',
      'textureSample(layered, smp, uv, 1',
      'textureSample(texture: texture_2d_array<f32>, sampler: sampler, coords: vec2, array_index: i32): vec4',
    ],
    [
      'textureLoad(',
      'textureLoad(layered, vec2i(0, 0), 2, 3',
      'textureLoad(texture: texture_2d_array<f32>, coords: vec2i, array_index: i32, level: u32): vec4',
    ],
    [
      'textureDimensions(',
      'textureDimensions(plain, 0',
      'textureDimensions(texture: texture_2d<f32>, level: u32): vec2u',
    ],
    [
      'textureSampleCompare(',
      'textureSampleCompare(shadows, cmp, uv, 1, 0.5',
      'textureSampleCompare(texture: texture_depth_2d_array, sampler: sampler_comparison, coords: vec2, array_index: i32, depth_ref: f32): f32',
    ],
  ])('is the compiled type of a layer or a level at %s', (hovered, typed, line) => {
    expect(textures.line(hovered)).toBe(`function ${line}`);
    expect(textures.signature(typed)).toBe(line);
  });

  const inferred = read(
    COMPUTE(`  const u: u32 = 1;
  const a = Math.min(u, 2);
  const b = array<u32, 2>(3, 4);
  const c: u32 = select(5, 6, true);
  out[0] = f32(a + b[0] + c);`),
  );

  it('is the compiled type at a Math member, an array and a select with a declared type', () => {
    expect(inferred.line('min(u')).toBe('(method) Math.min(a: u32, b: u32): u32');
    expect(inferred.line('array<u32')).toBe(
      'function array<u32, 2>(...values: u32[]): array<u32, 2>',
    );
    expect(inferred.line('select(5')).toBe(
      'function select(falseValue: u32, trueValue: u32, cond: bool): u32',
    );
  });
});

describe('signature help shows the line of the hover (Rule 12.7)', () => {
  const program = read(
    COMPUTE(`  const a = array(1., 2.);
  out[0] = a[0];`),
  );

  it('at an array that states no type argument', () => {
    const line = 'function array(...values: f32[]): array<f32, 2>';
    expect(program.line('array(1')).toBe(line);
    expect(program.signature('array(1., 2.')).toBe(line.slice('function '.length));
  });
});

describe('signature help at a call that is not complete', () => {
  const activeAt = (call: string): string | undefined => {
    const service = createTypeshadeLanguageService();
    const head = 'export function f(x: f32): void {\n  const r = ';
    const source = `"use typeshade";\n${head}${call.replace('|', '')}\n}\n`;
    service.openDocument(URI, source);
    const offset = source.indexOf(head) + head.length + call.indexOf('|');
    const help = service.getSignatureHelp(URI, service.positionAt(URI, offset));
    return help?.signatures[help.activeSignature]?.label;
  };

  it.each([
    ['array(|)', 'array(...values: readonly T[]): array<T, N>'],
    ['array(1., |)', 'array(...values: readonly T[]): array<T, N>'],
    ['array(1., 2|.)', 'array(...values: f32[]): array<f32, 2>'],
    ['array(\n  1|.,\n  2.,\n)', 'array(...values: f32[]): array<f32, 2>'],
    ['atan(1|.)', 'atan(x: f32): f32'],
    ['atan(1., x|)', 'atan(y: f32, x: f32): f32'],
    ['vec3(vec2(x), |)', 'vec3(x: vec2, y: f32, z: f32): vec3'],
  ])('shows a form that holds what is written in %j', (call, label) => {
    expect(activeAt(call)).toBe(label);
  });
});

describe('the result of a binding call reads as the author writes the type', () => {
  const bindings = read(`"use typeshade";
class Particle { position!: vec2; }
const buf = storage<array<f32>>(0, 1);
const nested = storage<array<array<f32, 4>>>(0, 2);
const particles = storage<array<Particle>, "read">(0, 3);
const camera = uniform<Particle>(1, 0);
const packed = storage<array<vec3<u32>>>(0, 4);
const transform = uniform<mat4x4<f32>>(1, 1);
@compute([1]) export function main(): void {
  buf[0] = nested[0][0] + particles[0].position.x + camera.position.y + f32(packed[0].x) + transform[0].x;
}
`);

  it.each([
    ['storage<array<f32>>', 'storage<array<f32>>', 'array<f32>'],
    ['storage<array<array', 'storage<array<array<f32, 4>>>', 'array<array<f32, 4>>'],
    ['storage<array<Particle', 'storage<array<Particle>, "read">', 'array<Particle>'],
    ['uniform<Particle', 'uniform<Particle>', 'Particle'],
    ['storage<array<vec3', 'storage<array<vec3u>>', 'array<vec3u>'],
    ['uniform<mat4x4', 'uniform<mat4x4<f32>>', 'mat4x4'],
  ])('at %s', (needle, name, result) => {
    expect(bindings.line(needle)).toBe(`function ${name}(slot: f32, binding: f32): ${result}`);
  });
});
