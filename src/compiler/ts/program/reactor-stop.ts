const KEPT_OUTPUT = 16_000;
const KEPT_STOPS = 4;

export interface ReactorStop {
  readonly error: unknown;
  readonly output: string;
}

let output = '';
let stops: readonly ReactorStop[] = [];

export const REACTOR_OUTPUT = {
  stdout: (): void => undefined,
  stderr: (text: string): void => {
    output = (output + text).slice(-KEPT_OUTPUT);
  },
};

export function recordReactorStop(error: unknown): void {
  stops = [...stops, { error, output }].slice(-KEPT_STOPS);
  output = '';
}

export function lastReactorStops(): readonly ReactorStop[] {
  return stops;
}
