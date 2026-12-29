import type { Stage } from './types.js';

export interface Binding {
  readonly set: number;
  readonly binding: number;
  readonly descriptor: number;
}

export interface SpirvModule {
  readonly stage: Stage;
  readonly entry: string;
  readonly bindings: readonly Binding[];
  readonly text: string;
}

const DESCRIPTOR = {
  sampler: 0,
  sampledImage: 2,
  storageImage: 3,
  uniformTexelBuffer: 4,
  storageTexelBuffer: 5,
  uniformBuffer: 6,
  storageBuffer: 7,
} as const;

const STAGES: Readonly<Record<string, Stage>> = {
  GLCompute: 'compute',
  Vertex: 'vertex',
  Fragment: 'fragment',
};

function descriptorOf(storage: string, type: readonly string[]): number {
  if (storage === 'StorageBuffer') return DESCRIPTOR.storageBuffer;
  if (storage === 'Uniform') return DESCRIPTOR.uniformBuffer;
  const [op, , dim, , , , sampled] = type;
  if (op === 'OpTypeSampler') return DESCRIPTOR.sampler;
  if (op !== 'OpTypeImage') throw new Error(`no descriptor type for ${storage} ${type.join(' ')}`);
  const storageImage = sampled === '2';
  if (dim === 'Buffer')
    return storageImage ? DESCRIPTOR.storageTexelBuffer : DESCRIPTOR.uniformTexelBuffer;
  return storageImage ? DESCRIPTOR.storageImage : DESCRIPTOR.sampledImage;
}

export function parseSpirvDump(dump: string): SpirvModule | undefined {
  const start = dump.indexOf('; SPIR-V');
  if (start === -1) return undefined;
  const text = dump.slice(start);
  const point = /OpEntryPoint (\w+) %\S+ "([^"]+)"/.exec(text);
  const stage = point === null ? undefined : STAGES[point[1]!];
  if (point === null || stage === undefined) throw new Error('the dump has no known entry point');
  const decoration = (name: string): Map<string, number> =>
    new Map(
      [...text.matchAll(new RegExp(`OpDecorate (%\\S+) ${name} (\\d+)`, 'g'))].map((m) => [
        m[1]!,
        Number(m[2]),
      ]),
    );
  const sets = decoration('DescriptorSet');
  const slots = decoration('Binding');
  const types = new Map(
    [...text.matchAll(/(%\S+) = (OpType.*)/g)].map((m) => [m[1]!, m[2]!.split(' ')]),
  );
  const bindings = [...text.matchAll(/(%\S+) = OpVariable (%\S+) (\w+)/g)].flatMap(
    ([, variable, pointer, storage]): Binding[] => {
      const set = sets.get(variable!);
      if (set === undefined) return [];
      const pointee = types.get(types.get(pointer!)![2]!)!;
      return [
        {
          set,
          binding: slots.get(variable!)!,
          descriptor: descriptorOf(storage!, pointee),
        },
      ];
    },
  );
  return { stage, entry: point[2]!, bindings, text };
}
