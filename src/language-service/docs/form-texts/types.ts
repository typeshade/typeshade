export interface FormText {
  readonly params: readonly string[];
  readonly typeParams?: Readonly<Record<string, string>>;
  readonly returns?: string;
  readonly summary?: string;
  readonly example?: string;
}

export type FormTexts = Readonly<Record<string, FormText>>;
