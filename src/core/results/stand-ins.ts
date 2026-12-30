import type { CpuValue } from '../cpu-runtime.js';
import { cpuTextureCall } from '../cpu-texture.js';
import type { ShaderType } from '../ir/index.js';
import { hashOf } from './random.js';
import { isResource, type Resource } from './trial.js';

export interface Store {
  readonly label: string;
  readonly value: CpuValue;
  readonly float: boolean;
}

export interface Effects {
  standIn: boolean;
  readonly stores: Map<string, Store>;
}

const DERIVATIVE = /^(fwidth|dpdx|dpdy)/;
const DERIVATIVE_SIZE = 0.01;
const SAMPLES = 4;
const SIZES = 1984;
const LAYER_COUNTS = 30;
const PHASES = 6283;

const sizeOf = (name: string): number => 64 + (hashOf(name) % SIZES);

function smooth(parts: readonly number[], seed: number, lane: number): number {
  let sum = (seed % PHASES) / 1000 + lane * 1.7;
  parts.forEach((v, i) => {
    const weight = 0.5 + ((i * 0.31 + lane * 0.17) % 1);
    sum += Number.isFinite(v) ? (v * 0.7 + 0.3) * weight : (Number.isNaN(v) ? 1009 : 2003) * weight;
  });
  return 0.5 + 0.5 * Math.sin(sum);
}

function flatten(args: readonly unknown[], parts: number[], names: string[]): void {
  for (const a of args) {
    if (isResource(a)) names.push(a.name);
    else if (Array.isArray(a)) flatten(a, parts, names);
    else if (typeof a === 'number' || typeof a === 'boolean') parts.push(Number(a));
  }
}

const elementOf = (type: ShaderType): 'f32' | 'i32' | 'u32' => {
  if (type.kind === 'storage-texture')
    return type.format.endsWith('uint') ? 'u32' : type.format.endsWith('sint') ? 'i32' : 'f32';
  return type.kind === 'texture' && type.elem !== 'f32' ? (type.elem as 'i32' | 'u32') : 'f32';
};

function texel(name: string, texture: Resource, parts: number[], seed: number): CpuValue {
  const element = elementOf(texture.type);
  const scalar =
    name.includes('Compare') ||
    (texture.type.kind === 'depth-texture' && !name.startsWith('textureGather'));
  const lane = (i: number): number => {
    const v = smooth(parts, seed, i);
    return element === 'f32' ? Math.fround(v) : Math.floor(v * 16);
  };
  return scalar ? lane(0) : [lane(0), lane(1), lane(2), lane(3)];
}

function dimensions(name: string, texture: Resource, args: readonly CpuValue[]): CpuValue {
  if (name === 'textureNumSamples') return SAMPLES;
  if (name.startsWith('textureNumLayers'))
    return 2 + (hashOf(`${texture.name} layers`) % LAYER_COUNTS);
  const level = typeof args[1] === 'number' ? args[1] : 0;
  const at = (axis: string): number =>
    Math.max(1, sizeOf(`${texture.name}${axis}`) >> Math.min(level, 31));
  const side = at('');
  if (name === 'textureDimensions1d') return side;
  const cube = String((texture.type as { dim?: unknown }).dim).startsWith('cube');
  const height = cube ? side : at(' height');
  return name === 'textureDimensions3d' ? [side, height, at(' depth')] : [side, height];
}

function store(texture: Resource, args: readonly CpuValue[], effects: Effects): void {
  const value = args[args.length - 1]!;
  const where = args
    .slice(1, -1)
    .map((a) => (Array.isArray(a) ? `(${a.join(', ')})` : String(a)))
    .join(', ');
  const label = `${texture.name} texel ${where}`;
  effects.stores.set(label, { label, value, float: elementOf(texture.type) === 'f32' });
}

export function standIn(name: string, args: CpuValue[], effects: Effects): CpuValue {
  const real = cpuTextureCall(name, args);
  if (real !== undefined) return real;
  const texture = args.find((a) => isResource(a)) as unknown as Resource | undefined;
  if (name === 'textureStore' && texture !== undefined) {
    store(texture, args, effects);
    return 0;
  }
  effects.standIn = true;
  if (name.startsWith('textureNum') || name.startsWith('textureDimensions'))
    return dimensions(name, texture!, args);
  const parts: number[] = [];
  const names: string[] = [];
  flatten(args, parts, names);
  if (DERIVATIVE.test(name)) {
    const seed = hashOf(name);
    const of = (i: number): number => Math.fround(DERIVATIVE_SIZE * smooth(parts, seed, i));
    const value = args[0]!;
    return Array.isArray(value) ? value.map((_, i) => of(i)) : of(0);
  }
  return texel(name, texture!, parts, hashOf(`${name} ${names.join(' ')}`));
}
