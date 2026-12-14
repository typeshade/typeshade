import type { KernelFace } from '../../../core/host-kernel.js';
import { hoverReason } from './hover-reason.js';

export const FRAGMENT_SENTENCE =
  'Draws one frame into target. The first draw into a canvas decides its tier: WebGPU, then WebGL2, then the CPU. The promise resolves when the frame is submitted; nothing is read back.';

export const PROGRAM_SENTENCE =
  'The compiled program: its shader text and the binding layout of each entry, which the program runtime loads.';

const COUNTED =
  'A loop whose trip count comes from an array runs from a count that the GPU computes. A write past the end of an array is dropped.';

const PUSHES =
  'An array that the function pushes onto may be passed as { array, length, offset? }. The pushes start at the length that the Buffer<u32> holds at offset, and the call leaves the new length there.';

const LOOP_ON_CPU = 'a loop of it runs on the CPU (TS8070)';

const CPU_ONLY_LOOP =
  'It runs on the CPU only, because a loop in it cannot run on the GPU; the compiler reports which loop and why.';

const cpuOnlySentence = (noGpu: string | undefined): string =>
  noGpu === LOOP_ON_CPU
    ? CPU_ONLY_LOOP
    : `It runs on the CPU only${noGpu === undefined ? '' : `: ${hoverReason(noGpu)}`}.`;

export const computeSentence = (entry: {
  readonly wg: readonly [number, number, number];
  readonly workgroupSizeOverrides?: readonly (string | null)[];
}): string =>
  `The workgroup size is [${entry.wg.join(', ')}]${
    entry.workgroupSizeOverrides?.some((n) => n !== null) === true ? ' by default' : ''
  }; the \`offset\` of \`{ indirect, offset? }\` counts elements, not bytes.`;

export function resourceSentence(length: number | null | undefined): string {
  const sizing =
    length === null
      ? ' The shader gives no size, so the host sets the length: call `resize(n)` or `set(data)` before `at` or `read`; until then `at` and `read` throw a TypeError.'
      : typeof length === 'number'
        ? ' An entry call takes a plain array of its elements, and refuses this resource with a TypeError.'
        : '';
  return `No dispose(): it lives as long as the module.${sizing}`;
}

export function kernelSentence(
  f: KernelFace,
  buffers: string | undefined,
  made: string,
  gap: string | undefined,
): string | undefined {
  const sentences = [
    f.gpu === undefined ? cpuOnlySentence(f.noGpu) : undefined,
    f.gpu?.loops.some((l) => l.device !== undefined) === true ? COUNTED : undefined,
    f.params.some((p) => p.k === 'array' && p.pushed === true) ? PUSHES : undefined,
    f.result.k !== 'void' && buffers === undefined
      ? `A call on a resource that does not wait is refused: its result, ${f.result.s}, is not held by a Buffer.`
      : undefined,
    made === '' ? undefined : made,
    gap,
  ].filter((x) => x !== undefined);
  return sentences.length === 0 ? undefined : sentences.join(' ');
}
