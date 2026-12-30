import type { Encoded } from './values.js';

export const RESULTS_VERSION = 1;
export const RUNS = 64;
export const FUNCTION_LIMIT = 1_000_000;

export interface AuthorInputs {
  readonly bindings?: Readonly<Record<string, unknown>>;
  readonly invocations?: Readonly<Record<string, readonly unknown[]>>;
  readonly args?: Readonly<Record<string, readonly unknown[]>>;
}

export interface RunRecord {
  readonly r: readonly Encoded[];
  readonly l?: readonly string[];
  readonly w?: Readonly<Record<string, Encoded>>;
  readonly d?: 1;
}

export interface FunctionRecord {
  readonly name: string;
  readonly base?: string;
  readonly file: string;
  readonly line: number;
  readonly params: readonly (readonly [string, string])[];
  readonly result: string;
  readonly declared: Readonly<Record<string, string>>;
  readonly reads: Readonly<Record<string, string>>;
  readonly notChecked?: string;
  readonly standIns?: true;
  readonly failure?: string;
  readonly defaults?: Readonly<Record<string, string>>;
  readonly labels: readonly string[];
  readonly runs: readonly (RunRecord | null)[];
}

export interface Branch {
  readonly file: string;
  readonly line: number;
  readonly name: string;
}

export interface FileResults {
  readonly file: string;
  readonly declared: Readonly<Record<string, string>>;
  readonly initial: Readonly<Record<string, Encoded>>;
  readonly functions: readonly FunctionRecord[];
  readonly notReached: readonly Branch[];
}
export const UNFIT = 'the saved inputs do not fit';
