import ts from 'typescript';

export interface Arrival {
  readonly sites: ReadonlySet<ts.Node>;
  readonly always: boolean;
}

export type Decide = (condition: ts.Expression) => boolean | undefined;

type State = Arrival | undefined;

class Unsupported extends Error {}

const within = (n: ts.Node, outer: ts.Node): boolean => n.pos >= outer.pos && n.end <= outer.end;

const join = (a: State, b: State): State =>
  a === undefined || b === undefined
    ? (a ?? b)
    : { sites: new Set([...a.sites, ...b.sites]), always: a.always && b.always };

const sometimes = (s: State): State => s && { ...s, always: false };

export function enclosingFunction(n: ts.Node): ts.SignatureDeclaration | undefined {
  for (let p: ts.Node | undefined = n.parent; p !== undefined; p = p.parent) {
    if (ts.isFunctionLike(p)) return p;
  }
  return undefined;
}

function leaves(n: ts.Node): boolean {
  if (ts.isFunctionLike(n)) return false;
  if (ts.isReturnStatement(n) || ts.isBreakOrContinueStatement(n) || ts.isThrowStatement(n)) {
    return true;
  }
  if (ts.isExpressionStatement(n) && n.expression.getText() === 'discard') return true;
  return ts.forEachChild(n, (c) => leaves(c) || undefined) === true;
}

const bare = (e: ts.Node): ts.Node => (ts.isParenthesizedExpression(e) ? bare(e.expression) : e);

export function guarded(at: ts.Node, stop: ts.Node, decide: Decide): boolean | undefined {
  let always = true;
  const arm = (condition: ts.Expression, wanted: boolean): boolean => {
    const known = decide(condition);
    if (known === undefined) always = false;
    return known === undefined || known === wanted;
  };
  for (let n = at; n !== stop && n.parent !== undefined; n = n.parent) {
    const p = n.parent;
    let reached = true;
    if (ts.isConditionalExpression(p) && n !== p.condition) {
      reached = arm(p.condition, n === p.whenTrue);
    } else if (ts.isBinaryExpression(p) && n === p.right) {
      const k = p.operatorToken.kind;
      if (k === ts.SyntaxKind.AmpersandAmpersandToken) reached = arm(p.left, true);
      else if (k === ts.SyntaxKind.BarBarToken) reached = arm(p.left, false);
    } else if (
      ts.isCallExpression(p) &&
      ts.isIdentifier(p.expression) &&
      p.expression.text === 'select' &&
      p.arguments.length === 3 &&
      n !== p.arguments[2] &&
      n !== p.expression
    ) {
      reached = arm(p.arguments[2]!, n === p.arguments[1]);
    }
    if (!reached) return undefined;
  }
  return always;
}

class Walk {
  found: State;
  private readonly breaks: State[] = [];
  private readonly continues: State[] = [];

  constructor(
    private readonly target: ts.Node,
    private readonly sites: readonly ts.Node[],
    private readonly decide: Decide,
  ) {}

  piece(e: ts.Node | undefined, ins: State, own?: ts.Node): State {
    if (e === undefined || ins === undefined) return ins;
    const top = own ?? bare(e);
    const inside = this.sites.filter((s) => s !== top && within(s, e));
    const during =
      inside.length === 0 ? ins : { ...ins, sites: new Set([...ins.sites, ...inside]) };
    if (within(this.target, e)) {
      const always = guarded(this.target, e, this.decide);
      if (always !== undefined) {
        this.found = join(this.found, { ...during, always: during.always && always });
      }
    }
    return this.sites.includes(top) ? { ...during, sites: new Set([top]) } : during;
  }

  declarations(list: ts.VariableDeclarationList, ins: State): State {
    return list.declarations.reduce((s, d) => this.piece(d, s, d), ins);
  }

  branch(condition: ts.Expression, wanted: boolean, ins: State): State {
    const known = this.decide(condition);
    return known === undefined ? sometimes(ins) : known === wanted ? ins : undefined;
  }

  loop(s: ts.IterationStatement, ins: State): State {
    const condition = ts.isForStatement(s)
      ? s.condition
      : ts.isWhileStatement(s) || ts.isDoStatement(s)
        ? s.expression
        : undefined;
    const each = ts.isForOfStatement(s) || ts.isForInStatement(s) ? s : undefined;
    let head = ins;
    if (ts.isForStatement(s) && s.initializer !== undefined) {
      head = ts.isVariableDeclarationList(s.initializer)
        ? this.declarations(s.initializer, head)
        : this.piece(s.initializer, head);
    }
    head = this.piece(each?.expression, head);
    const outer = this.breaks.length;
    const always = ins !== undefined && ins.always && !leaves(s.statement);
    let read = -1;
    while (head !== undefined && head.sites.size !== read) {
      read = head.sites.size;
      const [again, exit] = this.turn(s, condition, each, head);
      this.breaks.length = outer;
      const next = join(again, head)!;
      if (next.sites.size === read) return { ...join(next, exit)!, always };
      head = { ...next, always: head.always };
    }
    return head;
  }

  private turn(
    s: ts.IterationStatement,
    condition: ts.Expression | undefined,
    each: ts.ForInOrOfStatement | undefined,
    head: Arrival,
  ): readonly [State, State] {
    this.breaks.push(undefined);
    this.continues.push(undefined);
    let inner: State = head;
    if (!ts.isDoStatement(s)) {
      inner = this.piece(condition, inner);
      if (each !== undefined) inner = sometimes(this.piece(each.initializer, inner));
      if (condition !== undefined) inner = this.branch(condition, true, inner);
    }
    inner = join(this.statement(s.statement, inner), this.continues.pop());
    if (ts.isDoStatement(s)) inner = this.piece(condition, inner);
    if (ts.isForStatement(s)) inner = this.piece(s.incrementor, inner);
    return [inner, this.breaks.pop()];
  }

  cases(s: ts.SwitchStatement, ins: State): State {
    const start = this.piece(s.expression, ins);
    this.breaks.push(undefined);
    let through: State;
    for (const c of s.caseBlock.clauses) {
      if (ts.isCaseClause(c)) this.piece(c.expression, sometimes(start));
      through = this.statements(c.statements, join(sometimes(start), through));
    }
    const out = join(join(through, this.breaks.pop()), sometimes(start));
    return out && { ...out, always: start!.always && !this.exits(s.caseBlock) };
  }

  private exits(n: ts.Node): boolean {
    if (ts.isFunctionLike(n) || (ts.isBreakStatement(n) && n.label === undefined)) return false;
    if (ts.isReturnStatement(n) || ts.isContinueStatement(n)) return true;
    if (ts.isExpressionStatement(n) && n.expression.getText() === 'discard') return true;
    return ts.forEachChild(n, (c) => this.exits(c) || undefined) === true;
  }

  statements(list: readonly ts.Statement[], ins: State): State {
    return list.reduce<State>((s, c) => this.statement(c, s), ins);
  }

  statement(s: ts.Statement, ins: State): State {
    if (ins === undefined) return undefined;
    if (ts.isBlock(s)) return this.statements(s.statements, ins);
    if (ts.isVariableStatement(s)) return this.declarations(s.declarationList, ins);
    if (ts.isExpressionStatement(s)) return this.piece(s.expression, ins);
    if (ts.isIfStatement(s)) return this.choice(s, ins);
    if (ts.isIterationStatement(s, false)) return this.loop(s, ins);
    if (ts.isSwitchStatement(s)) return this.cases(s, ins);
    if (ts.isReturnStatement(s)) {
      this.piece(s.expression, ins);
      return undefined;
    }
    if (ts.isBreakOrContinueStatement(s) && s.label === undefined) {
      const to = ts.isBreakStatement(s) ? this.breaks : this.continues;
      if (to.length === 0) throw new Unsupported();
      to[to.length - 1] = join(to[to.length - 1], ins);
      return undefined;
    }
    if (ts.isFunctionDeclaration(s)) return this.piece(s, ins);
    if (
      ts.isEmptyStatement(s) ||
      ts.isTypeAliasDeclaration(s) ||
      ts.isInterfaceDeclaration(s) ||
      ts.isClassDeclaration(s)
    ) {
      return ins;
    }
    throw new Unsupported();
  }

  private choice(s: ts.IfStatement, ins: State): State {
    const start = this.piece(s.expression, ins);
    const known = this.decide(s.expression);
    const then = this.statement(s.thenStatement, this.branch(s.expression, true, start));
    const no = this.branch(s.expression, false, start);
    const other = s.elseStatement === undefined ? no : this.statement(s.elseStatement, no);
    if (known !== undefined) return known ? then : other;
    const out = join(then, other);
    return out && { ...out, always: start!.always && !leaves(s) };
  }
}

export function arrivalAt(
  target: ts.Node,
  start: readonly ts.Node[],
  sites: readonly ts.Node[],
  decide: Decide,
): Arrival | 'unread' | undefined {
  const fn = enclosingFunction(target) as ts.FunctionLikeDeclaration | undefined;
  if (fn?.body === undefined) return 'unread';
  const walk = new Walk(target, sites, decide);
  const ins: Arrival = { sites: new Set(start), always: true };
  try {
    if (ts.isBlock(fn.body)) walk.statement(fn.body, ins);
    else walk.piece(fn.body, ins);
  } catch (e) {
    if (e instanceof Unsupported) return 'unread';
    throw e;
  }
  return walk.found;
}
