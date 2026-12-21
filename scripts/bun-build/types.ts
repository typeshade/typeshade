export interface Rewrite {
  readonly filter: string;
  readonly statement: string;
  readonly replacement: string;
}

export interface BuildOptions {
  readonly entrypoints: string[];
  readonly target: 'browser';
  readonly format: 'esm';
  readonly minify?: boolean;
  readonly splitting?: boolean;
  readonly outdir?: string;
}

export interface BuildRequest extends BuildOptions {
  readonly rewrites?: readonly Rewrite[];
}

export interface BuildReply {
  readonly success: boolean;
  readonly logs: string[];
  readonly rewrites: number;
  readonly outputs: { readonly path: string; readonly kind: string; readonly text: string }[];
}

/** The part of Bun's bundler that the scripts use; the repository's type check has no Bun types. */
export interface BunBundler {
  build(options: Record<string, unknown>): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { readonly path: string; readonly kind: string; text(): Promise<string> }[];
  }>;
}
