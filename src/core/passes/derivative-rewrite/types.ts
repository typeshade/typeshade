import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import type { DerivativeRewriteReason } from './refusal.js';

export type Call = Extract<Expr, { op: 'call' }>;

export type TargetPlan =
  | { readonly kind: 'derivative' }
  | {
      readonly kind: 'grad';
      readonly gradFn: string;
      readonly layered: boolean;
      readonly bias?: number;
    }
  | { readonly kind: 'whole'; readonly what: 'depth' | '1d' };

export interface Frame {
  readonly block: readonly Stmt[];
  readonly index: number;
}

export interface Site {
  readonly frames: readonly Frame[];
  readonly inLoopHeader: boolean;
}

export interface Level {
  readonly fn: FuncDecl;
  readonly site: Site;
  readonly startFrame: number;
  readonly startIndex: number;
  readonly call: Call;
}

export interface Region {
  readonly items: readonly Stmt[];
  readonly owners: readonly { readonly at: number; readonly stmt: Stmt }[];
  readonly loops: readonly { readonly at: number; readonly loop: Extract<Stmt, { s: 'for' }> }[];
}

export interface ModuleFacts {
  readonly m: ModuleDecl;
  readonly byName: ReadonlyMap<string, FuncDecl>;
  readonly hosts: ReadonlySet<string>;
  readonly memory: ReadonlySet<string>;
  readonly written: ReadonlySet<string>;
  readonly externs: ReadonlySet<string>;
  readonly pure: Map<string, DerivativeRewriteReason | null>;
  readonly unlikeSlots: ReadonlySet<Expr>;
}

export interface Needs {
  readonly locals: Set<string>;
  readonly types: Map<string, ShaderType>;
  readonly params: Set<string>;
  readonly loadedTextures: Set<string>;
  readonly followsChoice?: boolean;
  crossesHostCall: boolean;
}

export interface Tap {
  readonly at: number;
  readonly call: Call;
  readonly plan: TargetPlan;
}
