export interface FormText {
  readonly params: readonly string[];
  readonly typeParams?: Readonly<Record<string, string>> | undefined;
  readonly returns?: string | undefined;
  readonly summary?: string | undefined;
  readonly example?: string | undefined;
}

export type FormTexts = Readonly<Record<string, FormText>>;

export interface ParamsAndResult {
  readonly params: readonly string[];
  readonly returns: string;
}

export interface ParamAndResult {
  readonly param: string;
  readonly returns: string;
}

export type Element = 'f32' | 'i32' | 'u32' | 'bool' | 'f64';
export type Lanes = 2 | 3 | 4;
export type Kind = 'vec' | 'scalar' | 'generic' | 'plain';
export type Domain = 'f32_f16' | 'fiu32_f16' | 'fi32_f16' | 'iu32';
