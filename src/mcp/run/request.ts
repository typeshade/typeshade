export const STEP_LIMIT = 2_000_000;

export const STOP_LIMIT = 20;

export const LOG_LIMIT = 50;

export interface RunRequest {
  readonly function: string;
  readonly args?: readonly unknown[];
  readonly invocation?: Readonly<Record<string, unknown>>;
  readonly bindings?: Readonly<Record<string, unknown>>;
  readonly precision?: 'f32' | 'f64';
  readonly breakpoints?: readonly number[];
  readonly gpuStubs?: boolean;
}

export interface RunSource {
  readonly file: string;
  readonly display: (file: string) => string;
}
