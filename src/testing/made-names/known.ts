export interface Known {
  readonly program: string;
  readonly from: string;
  readonly to: string;
  readonly issue: number | undefined;
}

export const KNOWN: readonly Known[] = [];
