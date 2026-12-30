export interface RunRequest {
  readonly file: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly limitMs: number;
}

export interface RunResult {
  readonly outcome: 'ok' | 'failed' | 'limit' | 'not-started';
  readonly stdout: string;
}

export interface SystemHost {
  readonly platform: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  newTemporaryFolder(): string;
  makeFolder(path: string): void;
  removeFolder(path: string): void;
  fileUrl(path: string): string;
  run(request: RunRequest): RunResult;
}
