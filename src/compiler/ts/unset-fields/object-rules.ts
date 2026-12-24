import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { SourceSpan } from '../../../core/ir/span.js';
import type { Shape, Unset } from './shape.js';

export interface ObjectRules {
  readonly fieldsOf: (struct: string) => readonly string[] | undefined;
  readonly startOf: (f: FuncDecl, object: string) => Shape | undefined;
  readonly afterSuper: (caller: FuncDecl, callee: FuncDecl, made: Shape, object: string) => Shape;
  readonly finished: (made: Shape) => Shape;
  readonly isWhole: (caller: FuncDecl, callee: FuncDecl) => boolean;
  readonly levelsOf: (f: FuncDecl) => { level: number; startLevel: number } | undefined;
  readonly levelAt: (f: FuncDecl, s: Stmt) => number;
  readonly stepTo: (f: FuncDecl, made: Shape, from: number, to: number, object: string) => Shape;
  readonly changedAfter: (f: FuncDecl, field: string, object: string) => StaleCopy;
  readonly refuse: (reasons: readonly Unset[], at: SourceSpan | undefined) => void;
  readonly noteSet: (before: Unset) => void;
  readonly noteWrite: (level: Unset, field: string) => void;
  readonly refuseMember: (callee: FuncDecl, on: Shape, at: SourceSpan | undefined) => void;
}

type StaleCopy = (variable: string | undefined) => Unset;
