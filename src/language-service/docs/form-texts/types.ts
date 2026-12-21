export interface FormText {
  readonly params: readonly string[];
  readonly typeParams?: Readonly<Record<string, string>> | undefined;
  readonly returns?: string | undefined;
  readonly summary?: string | undefined;
  readonly example?: string | undefined;
}

export type FormTexts = Readonly<Record<string, FormText>>;
