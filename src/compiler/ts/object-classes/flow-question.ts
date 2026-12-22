import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { WritesOfCalls } from './call-writes.js';
import type { CanHold } from './holders.js';
import type { Lowered } from './sole-name.js';
import type { Place, Step } from './written-while-held.js';

export interface CapturedObject {
  readonly name: string | undefined;
  readonly steps: readonly Step[];
  readonly reads: ReadonlySet<string> | undefined;
  readonly isVariable: boolean;
  readonly isSole: boolean;
  readonly isInCell: boolean;
  readonly isWrittenInside: boolean;
}

export interface FlowQuestion {
  readonly f: FuncDecl;
  readonly object: CapturedObject;
  readonly builds: (e: Expr) => boolean;
  readonly handedAt?: number;
  readonly handsTo?: ReadonlySet<string>;
  readonly held?: readonly string[];
  readonly isOtherWrite: (place: Place) => boolean;
  readonly isNewHere: (f: FuncDecl, name: string) => boolean;
  readonly mayMeet: (place: Place) => boolean;
  readonly isOtherRead: (place: Place, type: string) => boolean;
  readonly readsOtherwise: (callee: string) => boolean;
  readonly canHold: CanHold;
  readonly lowered: Lowered;
  readonly writesOf: WritesOfCalls;
  readonly open?: ReadonlySet<string>;
}

export interface FlowAnswer {
  readonly isBuilt: boolean;
  readonly isStaleByName: boolean;
  readonly isStaleOtherwise: boolean;
  readonly leavesInResult: boolean;
  readonly leavesElsewhere: boolean;
  readonly leavesThrough: ReadonlySet<string>;
}
