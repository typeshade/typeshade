import { isBuiltinCall } from '../builtin-ids.js';
import type { Expr, FuncDecl, Stmt } from '../ir/index.js';
import { eachStmtExpr, mapChildren } from '../ir/visit.js';
import { isConsoleCall } from '../passes/console-buffer.js';
import type { Place, Unknown } from './count.js';
import {
  bothOf,
  countedAsOneTurn,
  inTurns,
  NO_OPERATIONS,
  oneOperation,
  operationOf,
  sizeOf,
  type Operations,
} from './operations.js';
import { NO_LINE, type Owner, type Owners } from './owners.js';
import type { ForStmt } from './turns.js';

export type ByOwner = ReadonlyMap<Owner, Operations>;

export type LoopTurns = { readonly turns: number } | { readonly once: Unknown };

export interface WalkedProgram {
  readonly functions: readonly FuncDecl[];
  readonly owners: Owners | undefined;
  readonly at: Place;
  readonly loopKey: (loop: ForStmt) => string | undefined;
  readonly turnsOf: (loop: ForStmt) => LoopTurns;
}

export interface Walked {
  readonly byOwner: ByOwner;
  readonly inOneTurn: ReadonlyMap<string, Operations>;
}

class Tally {
  readonly byOwner = new Map<Owner, Operations>();

  constructor(private readonly at: Place) {}

  add(owner: Owner, operations: Operations): void {
    const before = this.byOwner.get(owner);
    this.byOwner.set(
      owner,
      before === undefined ? operations : bothOf(before, operations, this.at),
    );
  }

  addAll(all: ByOwner, as: (o: Operations) => Operations = (o) => o): void {
    for (const [owner, operations] of all) this.add(owner, as(operations));
  }

  total(): Operations {
    return totalOf([...this.byOwner.values()], this.at);
  }
}

export const totalOf = (all: readonly Operations[], at: Place): Operations =>
  all.reduce((sum, o) => bothOf(sum, o, at), NO_OPERATIONS);

class OperationWalk {
  private readonly functions: ReadonlyMap<string, FuncDecl>;
  private readonly known = new Map<FuncDecl, ByOwner>();
  readonly inOneTurn = new Map<string, Operations>();

  constructor(private readonly program: WalkedProgram) {
    this.functions = new Map(program.functions.map((f) => [f.name, f]));
  }

  ofFunction(f: FuncDecl): ByOwner {
    const known = this.known.get(f);
    if (known !== undefined) return known;
    const tally = new Tally(this.program.at);
    for (const s of f.body) this.stmt(s, tally);
    this.known.set(f, tally.byOwner);
    return tally.byOwner;
  }

  private stmt(s: Stmt, into: Tally): void {
    this.within(s, this.program.owners?.ofStatement(s) ?? NO_LINE, into);
  }

  private within(s: Stmt, owner: Owner, into: Tally): void {
    const kind = operationOf(s);
    if (kind !== undefined) into.add(owner, oneOperation(kind));
    if (s.s === 'for') {
      this.loop(s, owner, into);
      return;
    }
    eachStmtExpr(
      s,
      (e) => this.expr(e, owner, into),
      (b) => this.stmt(b, into),
    );
  }

  private loop(s: ForStmt, owner: Owner, into: Tally): void {
    this.within(s.init, owner, into);
    const test = new Tally(this.program.at);
    this.expr(s.cond, owner, test);
    const turn = new Tally(this.program.at);
    turn.addAll(test.byOwner);
    this.within(s.update, owner, turn);
    for (const b of s.body) this.stmt(b, turn);
    this.keepLargest(this.program.loopKey(s), turn.total());
    const counted = this.program.turnsOf(s);
    if ('once' in counted) {
      into.addAll(turn.byOwner, (o) => countedAsOneTurn(o, counted.once));
      return;
    }
    into.addAll(turn.byOwner, (o) => inTurns(o, counted.turns, this.program.at));
    into.addAll(test.byOwner);
  }

  private keepLargest(key: string | undefined, turn: Operations): void {
    if (key === undefined) return;
    const before = this.inOneTurn.get(key);
    if (before === undefined || sizeOf(turn) > sizeOf(before)) this.inOneTurn.set(key, turn);
  }

  private expr(e: Expr, around: Owner, into: Tally): void {
    if (!isConsoleCall(e)) this.evaluated(e, around, into);
  }

  private evaluated(e: Expr, around: Owner, into: Tally): void {
    const owner = this.program.owners?.ofExpression(e, around) ?? NO_LINE;
    const kind = operationOf(e);
    if (kind !== undefined) into.add(owner, oneOperation(kind));
    mapChildren(e, (c) => {
      this.expr(c, owner, into);
      return c;
    });
    if (e.op !== 'call' || e.host === true || isBuiltinCall(e)) return;
    const callee = this.functions.get(e.fn);
    if (callee !== undefined) into.addAll(this.ofFunction(callee));
  }
}

export function walkOperations(program: WalkedProgram, entry: FuncDecl): Walked {
  const walk = new OperationWalk(program);
  return { byOwner: walk.ofFunction(entry), inOneTurn: walk.inOneTurn };
}
