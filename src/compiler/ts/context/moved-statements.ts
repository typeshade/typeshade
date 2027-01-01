import type { Node } from 'typescript/ast';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { EFFECTFUL_INTRINSICS } from '../../../core/passes/effects.js';
import { orderedTemp } from '../../../core/ir/ordered-temp.js';
import { eachExpr } from '../../../core/ir/visit.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { RevertibleNames } from './revertible-names.js';
import { holding } from '../chosen-f32/held-value.js';
import { rootName } from '../place-chain.js';
import { spanOf } from '../span.js';
import { branchWrittenAs } from '../sequence/written-branch.js';
import { StandingMoves, type MovedFrom } from './standing-moves.js';
import { isCollectiveCall } from '../sequence/collective.js';
import {
  asOneUnit,
  beforeItsChoice,
  choiceOnReceiver,
  heldForOrder,
  isBeforeChoice,
  movedInto,
  movedTempOf,
} from '../sequence/moved.js';

const unmarked = (branch: Stmt): Stmt => branch;

export interface Tentative<R> {
  readonly value: R;
  readonly drop: () => void;
}

export abstract class MovedStatements extends RevertibleNames {
  private hoistable = false;
  private ownFrom = 0;
  private readonly hoisted: Stmt[] = [];
  private readonly moves = new StandingMoves();

  tentatively<R>(lower: () => R): Tentative<R> {
    const [statements, names] = [this.hoisted.length, this.namesMark()];
    const drop = (): void => {
      this.hoisted.splice(statements);
      this.revertNames(names);
    };
    try {
      return { value: lower(), drop };
    } catch (thrown) {
      drop();
      throw thrown;
    }
  }

  withoutTrace<R>(lower: () => R): R {
    const { value, drop } = this.tentatively(lower);
    drop();
    return value;
  }

  keepingIf<R>(lower: () => R, keeps: (value: R) => boolean): R {
    const { value, drop } = this.tentatively(lower);
    if (!keeps(value)) drop();
    return value;
  }

  withHoisting<R>(allowed: boolean, f: () => R): R {
    const [hoistable, ownFrom] = [this.hoistable, this.ownFrom];
    this.hoistable = allowed;
    if (allowed) this.ownFrom = this.hoisted.length;
    try {
      return f();
    } finally {
      this.hoistable = hoistable;
      this.ownFrom = ownFrom;
    }
  }

  canHoist(): boolean {
    return this.hoistable;
  }

  hoistTemp(prefix: string, init: Expr, from: MovedFrom): Expr {
    return this.movedOnce(
      from,
      prefix,
      [init],
      init.type,
      false,
      (name) => [{ s: 'let', name, expr: init }],
      [init],
    );
  }

  hoistBeforeChoice(prefix: string, value: Expr, from: Node): Expr {
    const span = spanOf(from.getSourceFile(), from);
    return this.movedOnce(
      from,
      prefix,
      [value],
      value.type,
      false,
      (name) => [beforeItsChoice(orderedTemp({ s: 'let', name, expr: value, span }))],
      [value],
    );
  }

  hoistOperand(prefix: string, operand: Expr, from: MovedFrom): Expr {
    return this.movedOnce(
      from,
      prefix,
      [operand],
      operand.type,
      false,
      (name) => [heldForOrder({ s: 'let', name, expr: operand })],
      [operand],
    );
  }

  private movedOnce(
    from: MovedFrom,
    prefix: string,
    parts: readonly (Expr | Stmt)[],
    type: ShaderType,
    mutable: boolean,
    make: (name: string) => Stmt[],
    held: readonly Expr[],
    slot?: object,
  ): Expr {
    const standing = this.moves.tempOf(from, prefix, parts, this.hoisted, slot);
    if (standing !== undefined) return holding({ ...standing }, ...held);
    const name = this.defineTemp(prefix, type, mutable);
    const statements = make(name).map((s) => movedInto(name, s));
    this.hoisted.push(...statements);
    const temp: Expr = { op: 'varref', type, name };
    this.moves.record(from, { prefix, slot, parts, temp, statements });
    return holding({ ...temp }, ...held);
  }

  runsCode(e: Expr): boolean {
    let found = false;
    eachExpr(e, (x) => {
      if (x.op === 'call' && (x.declRef !== undefined || EFFECTFUL_INTRINSICS.has(x.fn)))
        found = true;
      if (x.op === 'varref' && this.isMoved(x.name)) found = true;
    });
    return found;
  }

  private isMoved(name: string): boolean {
    return this.hoisted.some((s) => movedTempOf(s) === name);
  }

  isInOwnTemp(place: Expr): boolean {
    const root = rootName(place);
    return (
      root !== undefined && this.hoisted.slice(this.ownFrom).some((s) => movedTempOf(s) === root)
    );
  }

  isAlreadyHeld(e: Expr): boolean {
    const lets = new Set(this.hoisted.flatMap((s) => (s.s === 'let' ? [movedTempOf(s)] : [])));
    let isHeld = true;
    eachExpr(e, (x) => {
      if (x.op === 'call' && (x.declRef !== undefined || isCollectiveCall(x.fn))) isHeld = false;
      if (x.op === 'call' && EFFECTFUL_INTRINSICS.has(x.fn)) isHeld = false;
      if (x.op === 'varref' && this.isMoved(x.name) && !lets.has(x.name)) isHeld = false;
    });
    return isHeld;
  }

  hoistVar(prefix: string, init: Expr, from: MovedFrom, slot?: object): Expr {
    return this.movedOnce(
      from,
      prefix,
      [init],
      init.type,
      true,
      (name) => [{ s: 'var', name, type: init.type, init }],
      [init],
      slot,
    );
  }

  selectWithSetup(
    from: MovedFrom,
    cond: Expr,
    ifTrue: Expr,
    ifFalse: Expr,
    yes: readonly Stmt[] = [],
    no: readonly Stmt[] = [],
    marked?: (branch: Stmt) => Stmt,
  ): Expr {
    const written = <N extends Stmt | Expr>(branch: N): N =>
      'op' in from ? branch : branchWrittenAs(branch, from);
    if (yes.length === 0 && no.length === 0)
      return written({
        op: 'select',
        type: ifTrue.type,
        cond,
        ifTrue,
        ifFalse,
      });
    const { type } = ifTrue;
    const parts = [cond, ...yes, ...no, ifTrue, ifFalse];
    const runsBefore = [...yes, ...no].every(isBeforeChoice);
    const wrap = marked ?? (runsBefore ? beforeItsChoice : unmarked);
    return this.movedOnce(
      from,
      '_opt_branch',
      parts,
      type,
      true,
      (name) => {
        const target: Expr = { op: 'varref', type, name };
        return [
          wrap({ s: 'var', name, type }),
          wrap(
            written<Stmt>({
              s: 'if',
              arms: [
                {
                  cond,
                  body: asOneUnit(yes, [{ s: 'assign', target, expr: ifTrue }]),
                },
              ],
              elseBody: asOneUnit(no, [{ s: 'assign', target, expr: ifFalse }]),
            }),
          ),
        ];
      },
      [ifTrue, ifFalse],
    );
  }

  readBehindReceiver(
    from: MovedFrom,
    flag: Expr,
    there: Expr,
    absent: Expr,
    setup: readonly Stmt[],
  ): Expr {
    return this.selectWithSetup(from, flag, there, absent, setup, [], choiceOnReceiver);
  }

  matchWithSetup(
    from: MovedFrom,
    scrutinee: Expr,
    type: ShaderType,
    arms: readonly { readonly value: Expr; readonly setup: readonly Stmt[] }[],
  ): Expr {
    const last = arms.length - 1;
    if (arms.every((a) => a.setup.length === 0))
      return {
        op: 'matchExpr',
        type,
        scrutinee,
        cases: arms.slice(0, last).map((a, tag) => [tag, a.value] as const),
        default: arms[last]!.value,
      };
    const parts = [scrutinee, ...arms.flatMap((a) => [...a.setup, a.value])];
    return this.movedOnce(
      from,
      '_held',
      parts,
      type,
      true,
      (name) => {
        const target: Expr = { op: 'varref', type, name };
        const bodies = arms.map((a) =>
          asOneUnit(a.setup, [{ s: 'assign', target, expr: a.value }]),
        );
        return [
          { s: 'var', name, type },
          {
            s: 'switch',
            scrut: scrutinee,
            cases: bodies.slice(0, last).map((body, tag) => ({ values: [tag], body })),
            defaultBody: bodies[last]!,
          },
        ];
      },
      arms.map((a) => a.value),
    );
  }

  hoistMark(): number {
    return this.hoisted.length;
  }

  takeHoisted(mark: number): Stmt[] {
    return this.hoisted.splice(mark);
  }
}
