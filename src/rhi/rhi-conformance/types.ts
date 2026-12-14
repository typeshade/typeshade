import type { RhiDevice } from '../rhi.js';

export interface CaseResult {
  readonly name: string;
  readonly got?: readonly number[];
  readonly want?: readonly number[];
  readonly skipped?: string;
}

export interface ConformanceCase {
  readonly name: string;
  readonly covers: readonly string[];
  readonly refusedOnCpu?: string;
  readonly refusedOnWebgl2?: string;
  run(device: RhiDevice): Promise<{ got: number[]; want: number[] } | { skipped: string }>;
}
