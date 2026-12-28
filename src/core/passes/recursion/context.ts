import type { FuncDecl, StructDecl } from '../../ir/index.js';
import type { Blocks } from './blocks.js';
import type { Field, Frames } from './frames.js';

export interface Group {
  readonly members: readonly FuncDecl[];
  readonly names: ReadonlySet<string>;
  readonly frames: Frames;
  readonly blocks: Blocks;
  readonly entry: ReadonlyMap<string, number>;
  readonly params: ReadonlyMap<string, readonly Field[]>;
  readonly result: ReadonlyMap<string, string>;
  readonly structs: ReadonlyMap<string, StructDecl>;
  readonly temps: Map<string, Field[]>;
  readonly locals: Set<string>;
  nextSite(): number;
}

export interface Loop {
  readonly brk: number;
  readonly cont: number | undefined;
}

export interface Ctx {
  readonly group: Group;
  readonly fn: FuncDecl;
  readonly scopes: Map<string, Field>[];
  readonly loops: Loop[];
  readonly used: Map<string, number>;
}
