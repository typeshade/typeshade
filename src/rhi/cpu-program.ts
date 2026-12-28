import type { PackLayout } from '../core/manifest-types.js';
import type { WorkgroupVar } from '../core/workgroup-memory.js';

export const CPU_PROGRAM: unique symbol = Symbol.for('typeshade.cpuProgram') as never;

export interface CpuIoField {
  readonly name: string;
  readonly builtin?: string;
  readonly location?: number;
  readonly interpolate?: string;
  readonly integer?: true;
  readonly width?: number;
}

export type CpuIo =
  | { readonly kind: 'field'; readonly field: CpuIoField }
  | { readonly kind: 'struct'; readonly fields: readonly CpuIoField[] };

export interface CpuEntry {
  readonly fn: string;
  readonly stage: 'vertex' | 'fragment' | 'compute';
  readonly params: readonly CpuIo[];
  readonly out?: CpuIo;
  readonly workgroupSize?: readonly [number, number, number];
  readonly workgroupSizeOverrides?: readonly [string | null, string | null, string | null];
  readonly workgroupVars?: readonly WorkgroupVar[];
  readonly noCpu?: string;
}

export interface CpuBinding {
  readonly name: string;
  readonly group: number;
  readonly binding: number;
  readonly layout?: PackLayout;
  readonly kind: 'uniform' | 'storage' | 'handle';
  readonly noLayout?: string;
}

export interface CpuCode {
  readonly F: Readonly<Record<string, (...a: never[]) => unknown>>;
  readonly $: {
    bindings: Record<string, unknown>;
    vars: Record<string, unknown>;
    invocation?: readonly number[] | undefined;
  };
  readonly specialize?: (values: Readonly<Record<string, number | boolean>>) => CpuCode;
}

export interface CpuProgram {
  readonly code: CpuCode;
  readonly entries: Readonly<Record<string, CpuEntry>>;
  readonly bindings: readonly CpuBinding[];
  readonly workgroupZero: Readonly<Record<string, unknown>>;
  readonly overrides?: readonly { readonly name: string; readonly type: string }[];
}

export function isCpuProgram(v: unknown): v is CpuProgram {
  return (
    typeof v === 'object' &&
    v !== null &&
    'code' in v &&
    'entries' in v &&
    'bindings' in v &&
    'workgroupZero' in v
  );
}
