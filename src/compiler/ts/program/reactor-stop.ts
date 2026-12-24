const KEPT_OUTPUT = 16_000;

export interface ReactorStop {
  readonly error: unknown;
  readonly output: string;
}

let output = '';
let last: ReactorStop | undefined;

export const REACTOR_OUTPUT = {
  stdout: (): void => undefined,
  stderr: (text: string): void => {
    output = (output + text).slice(-KEPT_OUTPUT);
  },
};

export function recordReactorStop(error: unknown): void {
  last = { error, output };
  output = '';
}

export function lastReactorStop(): ReactorStop | undefined {
  return last;
}
