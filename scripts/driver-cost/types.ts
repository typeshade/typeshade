export interface VertexBuffer {
  readonly arrayStride: number;
  readonly attributes: readonly {
    readonly shaderLocation: number;
    readonly offset: number;
    readonly format: string;
  }[];
}

export interface RenderShape {
  readonly vertexEntry: string;
  readonly fragmentEntry: string;
  readonly buffers: readonly VertexBuffer[];
  readonly targets: readonly { readonly format: string }[];
}

export type Emit =
  { readonly wgsl: string; readonly renderWgsl?: string } | { readonly error: string };

export interface Unmeasured {
  readonly id: string;
  readonly reason: string;
}

export interface GlProgram {
  readonly id: string;
  readonly vertex: string;
  readonly fragment: string;
}

export interface Program {
  readonly id: string;
  readonly source: string;
  readonly render?: RenderShape;
  readonly emits: Readonly<Record<string, Emit>>;
}

export interface Corpus {
  readonly programs: readonly Program[];
  readonly gl: readonly GlProgram[];
  readonly unmeasured: readonly Unmeasured[];
  readonly passes: readonly string[];
}

export type Stage = 'compute' | 'vertex' | 'fragment';

export type Job =
  | { readonly kind: 'compute'; readonly wgsl: string; readonly entry: string }
  | ({ readonly kind: 'render'; readonly wgsl: string } & RenderShape);

export interface Stats {
  readonly instructions: number;
  readonly sgprs: number;
  readonly vgprs: number;
}

export type Outcome =
  { readonly stats: Partial<Record<Stage, Stats>> } | { readonly error: string };

export interface Entry {
  readonly id: string;
  readonly source: string;
  readonly stats?: Stats;
  readonly error?: string;
}

export const DEFAULT_VARIANT = 'default';

export const NO_FINAL_PASS = 'no final pass';
