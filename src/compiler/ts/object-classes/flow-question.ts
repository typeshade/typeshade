import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { WritesOfCalls } from './param-writes.js';
import type { CanHold } from './holders.js';
import type { Lowered, Named } from './known-uses.js';

export interface CapturedObject {
  readonly name: string;
  readonly reads: ReadonlySet<string> | undefined;
  readonly isInCell: boolean;
  readonly copies: readonly Named[];
}

export interface FlowQuestion {
  readonly f: FuncDecl;
  readonly object: CapturedObject;
  readonly builds: (e: Expr) => boolean;
  readonly held?: readonly string[];
  readonly canHold: CanHold;
  readonly lowered: Lowered;
  readonly writesOf: WritesOfCalls;
  readonly open?: ReadonlySet<string>;
}

export interface FlowAnswer {
  readonly isBuilt: boolean;
  readonly isStale: boolean;
  readonly leaves: boolean;
}
