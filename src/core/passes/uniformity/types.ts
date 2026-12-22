import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { SourceSpan } from '../../ir/span.js';

export type Uniformity = 'uniform' | 'non-uniform' | 'unknown';

export type Via =
  | 'branch'
  | 'short-circuit'
  | 'conditional'
  | 'loop'
  | 'return'
  | 'loop-return'
  | 'bound-return'
  | 'break'
  | 'continue'
  | 'switch-break';

export interface UniformityViolation {
  readonly fn: string;
  readonly callee: string;
  readonly kind: 'derivative' | 'barrier' | 'subgroup';
  readonly isDerivativeBuiltin: boolean;
  readonly cause: string;
  readonly via: Via;
  readonly span?: SourceSpan | undefined;
  readonly call: Extract<Expr, { op: 'call' }>;
}

export interface UniformityObservation {
  readonly stmt: Map<Stmt, Uniformity>;
  readonly call: Map<Expr, Uniformity>;
}

export interface Known {
  readonly at: Uniformity;
  readonly why: string;
  readonly via?: Via | undefined;
}

export type Env = Map<string, Known>;

// Why: Tint accepts a helper whose result does not depend on its non-uniform argument (measured on
// Chromium 141: five shapes), so a call site joins only the arguments the summary names. Locals are
// flow-insensitive on purpose: a larger summary can only refuse more (#180).

export interface Summary {
  readonly params: ReadonlySet<number>;
  // Why: Tint refuses a helper that returns a `private`, `workgroup` or `read_write` storage value
  // and accepts one that returns a `uniform` (measured), so one bit carries the address space out.
  readonly nonUniform: NonUniformSource | undefined;
  readonly writes: ReadonlyMap<number, ParamWrite>;
}

export type NonUniformSource = 'memory' | 'derivative';

export interface ParamWrite {
  readonly params: ReadonlySet<number>;
  readonly nonUniform: NonUniformSource | undefined;
}

export type ReturnDeps = ReadonlyMap<string, Summary>;

export interface UniformitySource {
  readonly builtIfs?: ReadonlyMap<Stmt, 'short-circuit' | 'conditional'>;
  readonly calleeText?: (call: Extract<Expr, { op: 'call' }>) => string | undefined;
  readonly observe?: UniformityObservation;
}

export interface Cx {
  readonly m: ModuleDecl;
  readonly f: FuncDecl;
  readonly paramAt: ReadonlyMap<string, Known>;
  readonly retDeps: ReturnDeps;
  readonly source: UniformitySource;
}

export interface Flow {
  env: Env;
  at: Uniformity;
  why: string;
  via?: Via | undefined;
  // Why: Tint accepts a `discard` under a non-uniform condition above a derivative, since the
  // invocation is demoted to a helper, so only a `return` diverges (measured).
  diverged: Known | undefined;
  broke?: Exit | undefined;
  continued?: Exit | undefined;
}

export interface Exit {
  readonly env: Env;
  readonly at?: Known;
}
