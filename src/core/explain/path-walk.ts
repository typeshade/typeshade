import { isBuiltinCall } from '../builtin-ids.js';
import type { Expr, FuncDecl, Stmt } from '../ir/index.js';
import { isConsoleCall } from '../ir/console-calls.js';
import { eachStmtExpr, mapChildren } from '../ir/visit.js';
import { isChoiceCall } from './operations.js';
import { NO_LINE, type Owner, type Owners } from './owners.js';
import type { ForStmt } from './turns.js';

export type Select = Extract<Expr, { op: 'select' }>;

export interface Way<N> {
  readonly before: N;
  readonly body: N;
}

export interface TurnParts<N> {
  readonly cond: N;
  readonly body: N;
  readonly update: N;
}

export interface Paths<N> {
  readonly pass: N;
  readonly then: (a: N, b: N) => N;
  readonly leave: (way: 'break' | 'continue' | 'return') => N;
  readonly choice: (at: Stmt | Expr, ways: readonly Way<N>[]) => N;
  readonly outOfSwitch: (n: N) => N;
  readonly ofCall: (n: N) => N;
  readonly loop: (loop: ForStmt, turn: TurnParts<N>) => N;
}

export interface WalkedProgram<N> {
  readonly functions: readonly FuncDecl[];
  readonly owners?: Owners;
  readonly valueOf: (node: Stmt | Expr, owner: Owner) => N | undefined;
  readonly takesOneArm: (e: Select) => boolean;
  readonly continuesItsIf: (s: Stmt) => boolean;
  readonly runsSteps?: (loop: ForStmt) => boolean;
  readonly called?: (callee: FuncDecl) => N;
  readonly looksInConsoleCalls?: boolean;
  readonly bothComputed?: (choice: Expr, arms: readonly N[]) => void;
}

const everyArm = <N>(paths: Paths<N>): Paths<N> => ({
  ...paths,
  leave: () => paths.pass,
  choice: (_, ways) =>
    ways.reduce((all, w) => paths.then(all, w.body), ways.at(-1)?.before ?? paths.pass),
});

export class PathWalk<N> {
  private readonly functions: ReadonlyMap<string, FuncDecl>;
  private readonly known = new Map<FuncDecl, N>();
  private readonly inSteps: Paths<N>;
  private at: Paths<N>;

  constructor(
    private readonly program: WalkedProgram<N>,
    private readonly paths: Paths<N>,
  ) {
    this.functions = new Map(program.functions.map((f) => [f.name, f]));
    this.inSteps = everyArm(paths);
    this.at = paths;
  }

  ofFunction(f: FuncDecl): N {
    const known = this.known.get(f);
    if (known !== undefined) return known;
    const node = this.paths.ofCall(this.following(this.paths, () => this.body(f.body)));
    this.known.set(f, node);
    return node;
  }

  private following<T>(paths: Paths<N>, walk: () => T): T {
    const outer = this.at;
    this.at = paths;
    const result = walk();
    this.at = outer;
    return result;
  }

  private body(body: readonly Stmt[]): N {
    return body.reduce((all, s) => this.at.then(all, this.stmt(s)), this.paths.pass);
  }

  private stmt(s: Stmt): N {
    return this.within(s, this.program.owners?.ofStatement(s) ?? NO_LINE);
  }

  private within(s: Stmt, owner: Owner): N {
    switch (s.s) {
      case 'if':
        return this.at.choice(s, this.waysOf(s, owner, this.paths.pass));
      case 'switch': {
        const before = this.expr(s.scrut, owner);
        const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []];
        const ways = bodies.map((b) => ({ before, body: this.at.outOfSwitch(this.body(b)) }));
        return this.at.choice(s, ways);
      }
      case 'for':
        return this.loop(s, owner);
      case 'break':
      case 'continue':
        return this.at.leave(s.s);
      case 'return':
        return this.at.then(this.held(s, owner), this.at.leave('return'));
      default:
        return this.held(s, owner);
    }
  }

  private waysOf(s: Extract<Stmt, { s: 'if' }>, owner: Owner, first: N): readonly Way<N>[] {
    const ways: Way<N>[] = [];
    let before = first;
    for (const { cond, body } of s.arms) {
      before = this.at.then(before, this.expr(cond, owner));
      ways.push({ before, body: this.body(body) });
    }
    const last = s.elseBody ?? [];
    const next = last.at(-1);
    if (next?.s !== 'if' || !this.program.continuesItsIf(next))
      return [...ways, { before, body: this.body(last) }];
    const ahead = this.at.then(before, this.body(last.slice(0, -1)));
    const nextOwner = this.program.owners?.ofStatement(next) ?? NO_LINE;
    return [...ways, ...this.waysOf(next, nextOwner, ahead)];
  }

  private loop(s: ForStmt, owner: Owner): N {
    const isSteps = this.program.runsSteps?.(s) === true;
    return this.following(isSteps ? this.inSteps : this.at, () => {
      const init = this.within(s.init, owner);
      const cond = this.expr(s.cond, owner);
      const update = this.within(s.update, owner);
      const body = this.body(s.body);
      return this.at.then(init, this.at.loop(s, { cond, body, update }));
    });
  }

  private held(s: Stmt, owner: Owner): N {
    let all = this.paths.pass;
    eachStmtExpr(
      s,
      (e) => (all = this.at.then(all, this.expr(e, owner))),
      () => {},
    );
    return this.valued(all, s, owner);
  }

  private valued(n: N, node: Stmt | Expr, owner: Owner): N {
    const value = this.program.valueOf(node, owner);
    return value === undefined ? n : this.at.then(n, value);
  }

  private expr(e: Expr, around: Owner): N {
    if (isConsoleCall(e) && this.program.looksInConsoleCalls !== true) return this.paths.pass;
    const owner = this.program.owners?.ofExpression(e, around) ?? NO_LINE;
    const all = this.valued(this.parts(e, owner), e, owner);
    if (e.op !== 'call' || e.host === true || isBuiltinCall(e)) return all;
    const callee = this.functions.get(e.fn);
    if (callee === undefined) return all;
    return this.at.then(all, this.program.called?.(callee) ?? this.ofFunction(callee));
  }

  private parts(e: Expr, owner: Owner): N {
    if (e.op === 'matchExpr') {
      const before = this.expr(e.scrutinee, owner);
      const values = [...e.cases.map(([, v]) => v), e.default];
      return this.at.choice(
        e,
        values.map((v) => ({ before, body: this.expr(v, owner) })),
      );
    }
    if (e.op === 'select' && this.program.takesOneArm(e)) {
      const before = this.expr(e.cond, owner);
      return this.at.choice(
        e,
        [e.ifTrue, e.ifFalse].map((v) => ({ before, body: this.expr(v, owner) })),
      );
    }
    const parts: N[] = [];
    mapChildren(e, (c) => {
      parts.push(this.expr(c, owner));
      return c;
    });
    if (e.op === 'select') this.program.bothComputed?.(e, parts.slice(1));
    if (e.op === 'call' && isChoiceCall(e)) this.program.bothComputed?.(e, parts.slice(0, 2));
    return parts.reduce((all, p) => this.at.then(all, p), this.paths.pass);
  }
}
