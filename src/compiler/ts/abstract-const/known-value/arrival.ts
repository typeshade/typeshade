import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  ForInOrOfStatement,
  ForStatement,
  FunctionLikeDeclaration,
  IfStatement,
  Node,
  SignatureDeclaration,
  Statement,
  SwitchStatement,
  VariableDeclarationList,
  WhileStatement,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isBreakOrContinueStatement,
  isBreakStatement,
  isCallExpression,
  isCaseClause,
  isClassDeclaration,
  isConditionalExpression,
  isContinueStatement,
  isDefaultClause,
  isEmptyStatement,
  isExpressionStatement,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isIdentifier,
  isIfStatement,
  isInterfaceDeclaration,
  isParameterDeclaration,
  isParenthesizedExpression,
  isReturnStatement,
  isSwitchStatement,
  isThrowStatement,
  isTypeAliasDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
  isWhileStatement,
} from 'typescript/ast/is';
import { isCodeSignature } from '../../syntax/code-signature.js';
import { calleeAt } from '../callee-at.js';

interface Arrival {
  readonly sites: ReadonlySet<Node>;
  readonly always: boolean;
  readonly inputs: ReadonlySet<Node>;
}

export type Decision = boolean | 'bound' | ReadonlySet<Node>;

type Decide = (condition: Expression) => Decision;

type State = Arrival | undefined;

class Unsupported extends Error {}

const within = (n: Node, outer: Node): boolean => n.pos >= outer.pos && n.end <= outer.end;

const join = (a: State, b: State): State =>
  a === undefined || b === undefined
    ? (a ?? b)
    : {
        sites: new Set([...a.sites, ...b.sites]),
        always: a.always && b.always,
        inputs: new Set([...a.inputs, ...b.inputs]),
      };

export const overlap = (a: ReadonlySet<Node>, b: ReadonlySet<Node>): boolean =>
  [...a].some((x) => b.has(x));

function under(s: State, known: Decision, wanted: boolean): State {
  if (s === undefined || known === wanted) return s;
  if (typeof known === 'boolean') return undefined;
  if (known === 'bound' || overlap(s.inputs, known)) return { ...s, always: false };
  return { ...s, inputs: new Set([...s.inputs, ...known]) };
}

export function enclosingFunction(n: Node): SignatureDeclaration | undefined {
  for (let p: Node | undefined = n.parent; p !== undefined; p = p.parent) {
    if (isCodeSignature(p)) return p;
  }
  return undefined;
}

function leaves(n: Node): boolean {
  if (isCodeSignature(n)) return false;
  if (isReturnStatement(n) || isBreakOrContinueStatement(n) || isThrowStatement(n)) {
    return true;
  }
  if (isExpressionStatement(n) && n.expression.getText() === 'discard') return true;
  return n.forEachChild((c) => leaves(c) || undefined) === true;
}

const bare = (e: Node): Node => (isParenthesizedExpression(e) ? bare(e.expression) : e);

function guarded(at: Node, stop: Node, ins: Arrival, decide: Decide): State {
  let state: State = ins;
  const arm = (condition: Expression, wanted: boolean): void => {
    state = under(state, decide(condition), wanted);
  };
  for (let n = at; n !== stop && n.parent !== undefined; n = n.parent) {
    const p = n.parent;
    if (isConditionalExpression(p) && n !== p.condition) {
      arm(p.condition, n === p.whenTrue);
    } else if (isBinaryExpression(p) && n === p.right) {
      const k = p.operatorToken.kind;
      if (k === SyntaxKind.AmpersandAmpersandToken) arm(p.left, true);
      else if (k === SyntaxKind.BarBarToken) arm(p.left, false);
    } else if (
      isCallExpression(p) &&
      isIdentifier(p.expression) &&
      p.expression.text === 'select' &&
      p.arguments.length === 3 &&
      calleeAt('select', p, Infinity) === undefined &&
      n !== p.arguments[2] &&
      n !== p.expression
    ) {
      arm(p.arguments[2]!, n === p.arguments[1]);
    }
  }
  return state;
}

type Loop = ForStatement | WhileStatement | ForInOrOfStatement;

const isLoop = (s: Node): s is Loop =>
  isForStatement(s) || isWhileStatement(s) || isForOfStatement(s) || isForInStatement(s);

class Walk {
  readonly found = new Map<Node, Arrival>();
  private readonly breaks: State[] = [];
  private readonly continues: State[] = [];

  constructor(
    private readonly targets: readonly Node[],
    private readonly sites: readonly Node[],
    private readonly decide: Decide,
  ) {}

  piece(e: Node | undefined, ins: State, own?: Node): State {
    if (e === undefined || ins === undefined) return ins;
    const top = own ?? bare(e);
    const inside = this.sites.filter((s) => s !== top && within(s, e));
    const during =
      inside.length === 0 ? ins : { ...ins, sites: new Set([...ins.sites, ...inside]) };
    for (const t of this.targets) {
      if (!within(t, e)) continue;
      const here = guarded(t, e, during, this.decide);
      if (here !== undefined) this.found.set(t, join(this.found.get(t), here)!);
    }
    return this.sites.includes(top) ? { ...during, sites: new Set([top]) } : during;
  }

  declarations(list: VariableDeclarationList, ins: State): State {
    return list.declarations.reduce((s, d) => this.piece(d, s, d), ins);
  }

  loop(s: Loop, ins: Arrival): State {
    const each = isForOfStatement(s) || isForInStatement(s);
    const condition = isForStatement(s) ? s.condition : s.expression;
    let start: State = ins;
    if (isForStatement(s) && s.initializer !== undefined) {
      start = isVariableDeclarationList(s.initializer)
        ? this.declarations(s.initializer, start)
        : this.piece(s.initializer, start);
    }
    if (each) start = this.piece(s.expression, start);
    const known = condition === undefined || this.decide(condition);
    const entry = each && typeof known === 'boolean' ? 'bound' : known;
    let head = start!;
    for (;;) {
      const [again, exit] = this.turn(s, each ? undefined : condition, entry, head);
      const next = join(head, again)!;
      if (next.sites.size === head.sites.size) {
        const out = join(again, exit);
        const { always, inputs } = leaves(s.statement)
          ? (out ?? { always: false, inputs: head.inputs })
          : head;
        return { ...join(next, exit)!, always, inputs };
      }
      head = { ...next, always: head.always, inputs: head.inputs };
    }
  }

  private turn(
    s: Loop,
    condition: Expression | undefined,
    entry: Decision,
    head: Arrival,
  ): readonly [State, State] {
    this.breaks.push(undefined);
    this.continues.push(undefined);
    let inner: State = this.piece(condition, head);
    if (isForOfStatement(s) || isForInStatement(s)) inner = this.piece(s.initializer, inner);
    inner = under(inner, entry, true);
    const skipped = inner === undefined ? head : undefined;
    inner = join(this.statement(s.statement, inner), this.continues.pop());
    if (isForStatement(s)) inner = this.piece(s.incrementor, inner);
    return [inner ?? skipped, this.breaks.pop()];
  }

  cases(s: SwitchStatement, ins: State): State {
    const start = this.piece(s.expression, ins)!;
    const known = this.decide(s.expression);
    const entry = under(start, typeof known === 'boolean' ? 'bound' : known, true);
    this.breaks.push(undefined);
    let through: State;
    for (const c of s.caseBlock.clauses) {
      if (isCaseClause(c)) this.piece(c.expression, entry);
      through = this.statements(c.statements, join(entry, through));
    }
    const out = join(through, this.breaks.pop());
    const all = s.caseBlock.clauses.some(isDefaultClause) ? out : join(out, entry);
    return all === undefined || this.exits(s.caseBlock)
      ? all
      : { ...all, always: start.always, inputs: start.inputs };
  }

  private exits(n: Node): boolean {
    if (isCodeSignature(n) || (isBreakStatement(n) && n.label === undefined)) return false;
    if (isReturnStatement(n) || isContinueStatement(n)) return true;
    if (isExpressionStatement(n) && n.expression.getText() === 'discard') return true;
    return n.forEachChild((c) => this.exits(c) || undefined) === true;
  }

  statements(list: readonly Statement[], ins: State): State {
    return list.reduce<State>((s, c) => this.statement(c, s), ins);
  }

  statement(s: Statement, ins: State): State {
    if (ins === undefined) return undefined;
    if (isBlock(s)) return this.statements(s.statements, ins);
    if (isVariableStatement(s)) return this.declarations(s.declarationList, ins);
    if (isExpressionStatement(s)) return this.piece(s.expression, ins);
    if (isIfStatement(s)) return this.choice(s, ins);
    if (isLoop(s)) return this.loop(s, ins);
    if (isSwitchStatement(s)) return this.cases(s, ins);
    if (isReturnStatement(s)) {
      this.piece(s.expression, ins);
      return undefined;
    }
    if (isBreakOrContinueStatement(s) && s.label === undefined) {
      const to = isBreakStatement(s) ? this.breaks : this.continues;
      if (to.length === 0) throw new Unsupported();
      to[to.length - 1] = join(to[to.length - 1], ins);
      return undefined;
    }
    if (isFunctionDeclaration(s)) return this.piece(s, ins);
    if (
      isEmptyStatement(s) ||
      isTypeAliasDeclaration(s) ||
      isInterfaceDeclaration(s) ||
      isClassDeclaration(s)
    ) {
      return ins;
    }
    throw new Unsupported();
  }

  private choice(s: IfStatement, ins: State): State {
    const start = this.piece(s.expression, ins)!;
    const known = this.decide(s.expression);
    const then = this.statement(s.thenStatement, under(start, known, true));
    const no = under(start, known, false);
    const other = s.elseStatement === undefined ? no : this.statement(s.elseStatement, no);
    if (typeof known === 'boolean') return known ? then : other;
    const out = join(then, other);
    return out === undefined || leaves(s)
      ? out
      : { ...out, always: start.always, inputs: start.inputs };
  }
}

export function arrivals(
  fn: SignatureDeclaration,
  targets: readonly Node[],
  sites: readonly Node[],
  decide: Decide,
): ReadonlyMap<Node, Arrival> | 'unread' {
  const body = (fn as FunctionLikeDeclaration).body;
  if (body === undefined || !targets.every((t) => within(t, body))) return 'unread';
  const walk = new Walk(targets, sites, decide);
  const ins: Arrival = {
    sites: new Set(sites.filter(isParameterDeclaration)),
    always: true,
    inputs: new Set(),
  };
  try {
    if (isBlock(body)) walk.statement(body, ins);
    else walk.piece(body, ins);
  } catch (e) {
    if (e instanceof Unsupported) return 'unread';
    throw e;
  }
  return walk.found;
}
