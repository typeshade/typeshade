import ts from 'typescript';
import { calleeAt } from '../callee-at.js';

interface Arrival {
  readonly sites: ReadonlySet<ts.Node>;
  readonly always: boolean;
}

export type Decision = boolean | 'free' | 'bound';

type Decide = (condition: ts.Expression) => Decision;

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

function guarded(at: ts.Node, stop: ts.Node, decide: Decide): boolean | undefined {
  let always = true;
  const arm = (condition: ts.Expression, wanted: boolean): boolean => {
    const known = decide(condition);
    if (known === 'bound') always = false;
    return typeof known === 'string' || known === wanted;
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
      calleeAt('select', p, Infinity) === undefined &&
      n !== p.arguments[2] &&
      n !== p.expression
    ) {
      reached = arm(p.arguments[2]!, n === p.arguments[1]);
    }
    if (!reached) return undefined;
  }
  return always;
}

type Loop = ts.ForStatement | ts.WhileStatement | ts.ForInOrOfStatement;

const isLoop = (s: ts.Node): s is Loop =>
  ts.isForStatement(s) ||
  ts.isWhileStatement(s) ||
  ts.isForOfStatement(s) ||
  ts.isForInStatement(s);

class Walk {
  readonly found = new Map<ts.Node, Arrival>();
  private readonly breaks: State[] = [];
  private readonly continues: State[] = [];

  constructor(
    private readonly targets: readonly ts.Node[],
    private readonly sites: readonly ts.Node[],
    private readonly decide: Decide,
  ) {}

  piece(e: ts.Node | undefined, ins: State, own?: ts.Node): State {
    if (e === undefined || ins === undefined) return ins;
    const top = own ?? bare(e);
    const inside = this.sites.filter((s) => s !== top && within(s, e));
    const during =
      inside.length === 0 ? ins : { ...ins, sites: new Set([...ins.sites, ...inside]) };
    for (const t of this.targets) {
      if (!within(t, e)) continue;
      const always = guarded(t, e, this.decide);
      if (always === undefined) continue;
      this.found.set(t, join(this.found.get(t), { ...during, always: during.always && always })!);
    }
    return this.sites.includes(top) ? { ...during, sites: new Set([top]) } : during;
  }

  declarations(list: ts.VariableDeclarationList, ins: State): State {
    return list.declarations.reduce((s, d) => this.piece(d, s, d), ins);
  }

  branch(condition: ts.Expression, wanted: boolean, ins: State): State {
    const known = this.decide(condition);
    if (known === 'bound') return sometimes(ins);
    return known === 'free' || known === wanted ? ins : undefined;
  }

  loop(s: Loop, ins: Arrival): State {
    const each = ts.isForOfStatement(s) || ts.isForInStatement(s);
    const condition = ts.isForStatement(s) ? s.condition : s.expression;
    let start: State = ins;
    if (ts.isForStatement(s) && s.initializer !== undefined) {
      start = ts.isVariableDeclarationList(s.initializer)
        ? this.declarations(s.initializer, start)
        : this.piece(s.initializer, start);
    }
    if (each) start = this.piece(s.expression, start);
    const bound = condition !== undefined && this.decide(condition) === 'bound';
    let head = start!;
    for (;;) {
      const [again, exit] = this.turn(s, each ? undefined : condition, bound, head);
      const next = join(head, again)!;
      if (next.sites.size === head.sites.size) {
        const out = join(again, exit);
        const steady = bound ? !leaves(s.statement) : out === undefined ? false : out.always;
        return { ...join(next, exit)!, always: head.always && steady };
      }
      head = { ...next, always: head.always };
    }
  }

  private turn(
    s: Loop,
    condition: ts.Expression | undefined,
    bound: boolean,
    head: Arrival,
  ): readonly [State, State] {
    this.breaks.push(undefined);
    this.continues.push(undefined);
    let inner: State = this.piece(condition, head);
    if (ts.isForOfStatement(s) || ts.isForInStatement(s)) inner = this.piece(s.initializer, inner);
    if (condition !== undefined) inner = this.branch(condition, true, inner);
    else if (bound) inner = sometimes(inner);
    const skipped = inner === undefined ? head : undefined;
    inner = join(this.statement(s.statement, inner), this.continues.pop());
    if (ts.isForStatement(s)) inner = this.piece(s.incrementor, inner);
    return [inner ?? skipped, this.breaks.pop()];
  }

  cases(s: ts.SwitchStatement, ins: State): State {
    const start = this.piece(s.expression, ins)!;
    const bound = this.decide(s.expression) !== 'free';
    const entry = bound ? sometimes(start) : start;
    this.breaks.push(undefined);
    let through: State;
    for (const c of s.caseBlock.clauses) {
      if (ts.isCaseClause(c)) this.piece(c.expression, entry);
      through = this.statements(c.statements, join(entry, through));
    }
    const out = join(through, this.breaks.pop());
    const all = s.caseBlock.clauses.some(ts.isDefaultClause) ? out : join(out, entry);
    return all && bound ? { ...all, always: start.always && !this.exits(s.caseBlock) } : all;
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
    if (isLoop(s)) return this.loop(s, ins);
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
    if (typeof known === 'boolean') return known ? then : other;
    const out = join(then, other);
    return known === 'free' ? out : out && { ...out, always: start!.always && !leaves(s) };
  }
}

export function arrivals(
  fn: ts.SignatureDeclaration,
  targets: readonly ts.Node[],
  sites: readonly ts.Node[],
  decide: Decide,
): ReadonlyMap<ts.Node, Arrival> | 'unread' {
  const body = (fn as ts.FunctionLikeDeclaration).body;
  if (body === undefined || !targets.every((t) => within(t, body))) return 'unread';
  const walk = new Walk(targets, sites, decide);
  const ins: Arrival = { sites: new Set(sites.filter(ts.isParameter)), always: true };
  try {
    if (ts.isBlock(body)) walk.statement(body, ins);
    else walk.piece(body, ins);
  } catch (e) {
    if (e instanceof Unsupported) return 'unread';
    throw e;
  }
  return walk.found;
}
