export interface WgslSpecOverload {
  readonly signature: string;
  readonly parameterization: string;
  readonly description: string;
}

export type WgslSpecFunctions = Readonly<Record<string, readonly WgslSpecOverload[]>>;

export interface WgslSpecDescriptions {
  readonly notice: string;
  readonly commit: string;
  readonly functions: WgslSpecFunctions;
}
