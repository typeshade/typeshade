import type { SourceFile } from 'typescript/ast';
import type { Checker, Program } from 'typescript/sync';

export type SignalName = 'layer' | 'breadth' | 'home' | 'cohesion' | 'ownership';

export type Remedy =
  | 'move the file'
  | 'split along the components'
  | 'design change inside a declaration'
  | 'give the rule to its owner'
  | 'none (report)';

export type Evidence = Record<string, string | number | boolean | readonly string[]>;

export interface Finding {
  signal: SignalName;
  file: string;
  line: number;
  kind: string;
  evidence: Evidence;
  remedy: Remedy;
}

export interface ShapeContext {
  root: string;
  program: Program;
  checker: Checker;
  analysed: readonly SourceFile[];
  all: readonly SourceFile[];
  product: readonly SourceFile[];
  wanted: ReadonlySet<string> | undefined;
  unmatched: readonly string[];
  rel(sf: SourceFile): string;
  skipped: Readonly<Record<string, number>>;
}

export type Signal = (ctx: ShapeContext) => Finding[];
