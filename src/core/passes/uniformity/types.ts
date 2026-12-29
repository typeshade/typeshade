import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import type { SourceSpan } from '../../ir/span.js';

export type Uniformity = 'uniform' | 'non-uniform' | 'unknown';

export type BuiltIf = 'short-circuit' | 'conditional' | 'optional-chain';

export type Via =
  | BuiltIf
  | 'branch'
  | 'dispatch'
  | 'held-function'
  | 'held-union'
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
  readonly isProven: boolean;
  readonly span?: SourceSpan | undefined;
  readonly call: Extract<Expr, { op: 'call' }>;
}

export interface UniformityObservation {
  readonly stmt: Map<Stmt, Uniformity>;
  readonly call: Map<Expr, Uniformity>;
  readonly slot: Map<Expr, Uniformity>;
}

export interface Known {
  readonly at: Uniformity;
  readonly why: string;
  readonly via?: Via | undefined;
  readonly choice?: Chosen | undefined;
  readonly unproven?: Unproven | undefined;
}

export type KnownOf = (e: Expr) => Known;

export interface Chosen {
  readonly at: Uniformity;
  readonly why: string;
  readonly tag?: number | 'varies' | undefined;
}

export interface Unproven {
  readonly why: string;
  readonly via: Via;
}

export type Env = Map<string, Known>;

export type NonUniformSource = 'memory' | 'module variable' | 'derivative' | 'recursion';

export interface Taint {
  readonly params: ReadonlySet<number>;
  readonly nonUniform: NonUniformSource | undefined;
}

// Why: Tint accepts a helper whose result does not depend on its non-uniform argument, and refuses one
// that returns a `private`, `workgroup` or `read_write` storage value (measured). An object that a call
// takes by pointer has a taint of its own when the call returns, also when the call only reads it.
export interface Effects {
  readonly result: Taint;
  readonly objects: ReadonlyMap<number, Taint>;
  readonly inPlace: ReadonlySet<number>;
}

export type ReturnDeps = (
  call: Extract<Expr, { op: 'call' }>,
  caller: FuncDecl,
) => Effects | undefined;

export type Choice = 'function' | 'union';

export interface UniformitySource {
  readonly builtIfs?: ReadonlyMap<Stmt, BuiltIf>;
  readonly calleeText?: (call: Extract<Expr, { op: 'call' }>) => string | undefined;
  readonly choosesBy?: (type: ShaderType) => Choice | undefined;
  readonly isCaptureStore?: (name: string) => boolean;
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
  unproven?: Unproven | undefined;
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
