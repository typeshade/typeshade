// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  BindingName,
  CallExpression,
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  PropertyAccessExpression,
  SourceFile,
  Statement,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isBindingElement,
  isBlock,
  isBreakStatement,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isClassLikeDeclaration,
  isConditionalExpression,
  isConstructorDeclaration,
  isContinueStatement,
  isDefaultClause,
  isDoStatement,
  isElementAccessExpression,
  isExpressionStatement,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isIfStatement,
  isIterationStatement,
  isLabeledStatement,
  isMethodDeclaration,
  isNewExpression,
  isNonNullExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isReturnStatement,
  isSatisfiesExpression,
  isSetAccessorDeclaration,
  isSpreadAssignment,
  isSwitchStatement,
  isThrowStatement,
  isToken,
  isTypeAssertion,
  isTypeNode,
  isVariableDeclarationList,
  isVariableStatement,
  isWhileStatement,
} from 'typescript/ast/is';
import { referenceOf } from './object-reference/written.js';
import { isUndefinedLiteral, optionalTestOperand, writesUndefinedUnion } from './optional.js';
import { isShorthandProperty } from './syntax/shorthand-property.js';

export type Narrowing = 'absent' | number | { readonly sources: readonly (Expression | null)[] };

interface Tracked {
  readonly name: string;
  readonly isConst: boolean;
  readonly root?: Tracked;
  readonly path?: string;
  readonly paths?: Map<string, Tracked>;
}

function pathOf(root: Tracked, path: string): Tracked {
  const base = root.root ?? root;
  const paths = (base as { paths?: Map<string, Tracked> }).paths ?? new Map<string, Tracked>();
  (base as { paths?: Map<string, Tracked> }).paths = paths;
  let t = paths.get(path);
  if (t === undefined) {
    t = { name: `${base.name}.${path}`, isConst: false, root: base, path };
    paths.set(path, t);
  }
  return t;
}

const under = (t: Tracked, root: Tracked, prefix: string): boolean =>
  t.root === root &&
  t.path !== undefined &&
  (prefix === '' || t.path === prefix || t.path.startsWith(`${prefix}.`));

const clearUnder = (s: State, root: Tracked, prefix: string): State => {
  if (s === null) return s;
  let out: Map<Tracked, Narrowing> | undefined;
  for (const t of s.keys()) {
    if (under(t, root, prefix)) {
      out ??= new Map(s);
      out.delete(t);
    }
  }
  return out ?? s;
};

type State = ReadonlyMap<Tracked, Narrowing> | null;

interface Facts {
  readonly t: ReadonlyMap<Tracked, number>;
  readonly f: ReadonlyMap<Tracked, number>;
}

interface Target {
  readonly label: string | undefined;
  readonly loop: boolean;
  readonly breaks: State[];
  readonly continues: State[];
}

const same = (a: Narrowing, b: Narrowing): boolean =>
  a === b ||
  (typeof a === 'object' &&
    typeof b === 'object' &&
    a.sources.length === b.sources.length &&
    a.sources.every((x) => b.sources.includes(x)));

const meet = (a: Narrowing, b: Narrowing): Narrowing | undefined => {
  if (typeof a === 'number' || typeof b === 'number')
    return typeof a === 'number' && typeof b === 'number' ? a | b : undefined;
  if (a === 'absent' || b === 'absent') return a === b ? 'absent' : undefined;
  const sources = [...a.sources];
  for (const x of b.sources) if (!sources.includes(x)) sources.push(x);
  return { sources };
};

const join = (a: State, b: State): State => {
  if (a === null) return b;
  if (b === null) return a;
  const out = new Map<Tracked, Narrowing>();
  for (const [t, n] of a) {
    const m = b.get(t);
    if (m === undefined) continue;
    const met = meet(n, m);
    if (met !== undefined) out.set(t, met);
  }
  return out;
};

const joinAll = (states: readonly State[]): State =>
  states.reduce<State>((acc, s) => join(acc, s), null);

const equal = (a: State, b: State): boolean => {
  if (a === null || b === null) return a === b;
  if (a.size !== b.size) return false;
  for (const [t, n] of a) {
    const m = b.get(t);
    if (m === undefined || !same(n, m)) return false;
  }
  return true;
};

const set = (s: State, t: Tracked, n: Narrowing | undefined): State => {
  if (s === null) return s;
  const out = new Map(s);
  if (n === undefined) out.delete(t);
  else out.set(t, n);
  return out;
};

const apply = (s: State, facts: ReadonlyMap<Tracked, number>): State => {
  if (s === null || facts.size === 0) return s;
  const out = new Map(s);
  for (const [t, n] of facts) {
    const old = out.get(t);
    out.set(t, typeof old === 'number' ? old & n : n);
  }
  return out;
};

const NO_FACTS: Facts = { t: new Map(), f: new Map() };

const skipParens = (e: Expression): Expression => {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
};

const tables = new WeakMap<SourceFile, ReadonlyMap<Node, Narrowing>>();

export function narrowingAt(
  sourceFile: SourceFile,
  id: Identifier | PropertyAccessExpression,
): Narrowing | undefined {
  let table = tables.get(sourceFile);
  if (table === undefined) {
    table = walkFile(sourceFile);
    tables.set(sourceFile, table);
  }
  return table.get(id);
}

function assignedNames(body: Node, after: number): Set<string> {
  const out = new Set<string>();
  const visit = (n: Node): void => {
    if (isBinaryExpression(n)) {
      const k = n.operatorToken.kind;
      if (
        k >= SyntaxKind.FirstAssignment &&
        k <= SyntaxKind.LastAssignment &&
        n.getStart() >= after
      ) {
        const root = rootOf(n.left);
        if (root !== undefined) out.add(root.text);
      }
    }
    if (
      (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
      (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken) &&
      n.getStart() >= after
    ) {
      const root = rootOf(n.operand);
      if (root !== undefined) out.add(root.text);
    }
    n.forEachChild(visit);
  };
  visit(body);
  return out;
}

function rootOf(e: Expression): Identifier | undefined {
  let x = skipParens(e);
  while (isPropertyAccessExpression(x) && x.questionDotToken === undefined) {
    x = skipParens(x.expression);
  }
  return isIdentifier(x) ? x : undefined;
}

function pathText(e: Expression): string | undefined {
  const x = skipParens(e);
  if (isIdentifier(x)) return '';
  if (isPropertyAccessExpression(x) && x.questionDotToken === undefined) {
    const base = pathText(x.expression);
    if (base === undefined) return undefined;
    return base === '' ? x.name.text : `${base}.${x.name.text}`;
  }
  return undefined;
}

function referenceParams(sourceFile: SourceFile): ReadonlyMap<string, ReadonlySet<number>> {
  const out = new Map<string, Set<number>>();
  const visit = (n: Node): void => {
    if (isFunctionDeclaration(n) && n.name !== undefined) {
      const refs = new Set<number>();
      n.parameters.forEach((p, i) => {
        if (referenceOf(p, sourceFile) !== undefined) refs.add(i);
      });
      if (refs.size > 0) out.set(n.name.text, refs);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

function writingMethods(sourceFile: SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  const writesThis = (body: Node): boolean => {
    let found = false;
    const visit = (n: Node): void => {
      if (found) return;
      if (isArrowFunction(n) || isFunctionExpression(n) || isFunctionDeclaration(n)) return;
      const target = isBinaryExpression(n)
        ? n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
          n.operatorToken.kind <= SyntaxKind.LastAssignment
          ? n.left
          : undefined
        : (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
            (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
          ? n.operand
          : undefined;
      if (target !== undefined) {
        let x = skipParens(target);
        while (isPropertyAccessExpression(x) || isElementAccessExpression(x)) {
          x = skipParens(x.expression);
        }
        if (x.kind === SyntaxKind.ThisKeyword) {
          found = true;
          return;
        }
      }
      n.forEachChild(visit);
    };
    visit(body);
    return found;
  };
  const visit = (n: Node): void => {
    if (isClassLikeDeclaration(n)) {
      for (const m of n.members) {
        if (isMethodDeclaration(m) && m.body !== undefined && writesThis(m.body)) {
          out.add(m.name.getText(sourceFile));
        }
        if (isSetAccessorDeclaration(m)) out.add(m.name.getText(sourceFile));
      }
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

function walkFile(sourceFile: SourceFile): ReadonlyMap<Node, Narrowing> {
  const result = new Map<Node, Narrowing>();
  const references = referenceParams(sourceFile);
  const writers = writingMethods(sourceFile);

  const walkFunction = (
    fn: FunctionLikeDeclaration,
    outerScopes: readonly Map<string, Tracked | null>[],
    outer: ReadonlyMap<Tracked, Narrowing>,
  ): void => {
    const body = fn.body;
    if (body === undefined) return;
    const scopes: Map<string, Tracked | null>[] = [
      ...outerScopes.map((m) => new Map(m)),
      new Map(),
    ];
    const own = scopes[scopes.length - 1]!;
    for (const p of fn.parameters) {
      if (isIdentifier(p.name)) own.set(p.name.text, { name: p.name.text, isConst: false });
      else declarePattern(p.name, own, false);
    }
    const targets: Target[] = [];

    const resolve = (name: string): Tracked | null => {
      for (let i = scopes.length - 1; i >= 0; i--) {
        const hit = scopes[i]!.get(name);
        if (hit !== undefined) return hit;
      }
      return null;
    };
    const define = (name: string, tracked: Tracked | null): void => {
      scopes[scopes.length - 1]!.set(name, tracked);
    };

    const closure = (node: FunctionLikeDeclaration, s: State): void => {
      const kept = new Map<Tracked, Narrowing>();
      if (s !== null) {
        const later = assignedNames(body, node.getStart());
        for (const [t, n] of s) {
          if (t.path !== undefined) continue;
          if (t.isConst || !later.has(t.name)) kept.set(t, n);
        }
      }
      walkFunction(node, scopes, kept);
    };

    const facts = (e: Expression): Facts => {
      const x = skipParens(e);
      if (isPrefixUnaryExpression(x) && x.operator === SyntaxKind.ExclamationToken) {
        const inner = facts(x.operand);
        return { t: inner.f, f: inner.t };
      }
      if (isBinaryExpression(x)) {
        const k = x.operatorToken.kind;
        if (k === SyntaxKind.AmpersandAmpersandToken) {
          const a = facts(x.left);
          const b = facts(x.right);
          const t = new Map(a.t);
          for (const [tr, n] of b.t) t.set(tr, (t.get(tr) ?? 7) & n);
          const f = new Map<Tracked, number>();
          for (const [tr, n] of a.f) if (b.f.get(tr) === n) f.set(tr, n);
          return { t, f };
        }
        if (k === SyntaxKind.BarBarToken) {
          const a = facts(x.left);
          const b = facts(x.right);
          const f = new Map(a.f);
          for (const [tr, n] of b.f) f.set(tr, (f.get(tr) ?? 7) & n);
          const t = new Map<Tracked, number>();
          for (const [tr, n] of a.t) if (b.t.get(tr) === n) t.set(tr, n);
          return { t, f };
        }
        const equality =
          k === SyntaxKind.EqualsEqualsEqualsToken || k === SyntaxKind.EqualsEqualsToken;
        const inequality =
          k === SyntaxKind.ExclamationEqualsEqualsToken || k === SyntaxKind.ExclamationEqualsToken;
        if (equality || inequality) {
          const operand = optionalTestOperand(x);
          const tested = operand === undefined ? undefined : skipParens(operand);
          if (tested !== undefined) {
            const t = trackedOf(tested);
            if (t !== null) {
              const loose =
                k === SyntaxKind.EqualsEqualsToken || k === SyntaxKind.ExclamationEqualsToken;
              const absent = loose
                ? 3
                : isUndefinedLiteral(x.left) || isUndefinedLiteral(x.right)
                  ? 1
                  : 2;
              const whenTrue = new Map<Tracked, number>([[t, equality ? absent : 7 ^ absent]]);
              const whenFalse = new Map<Tracked, number>([[t, equality ? 7 ^ absent : absent]]);
              return { t: whenTrue, f: whenFalse };
            }
          }
        }
      }
      return NO_FACTS;
    };

    const trackedOf = (e: Expression): Tracked | null => {
      const root = rootOf(e);
      const path = pathText(e);
      if (root === undefined || path === undefined) return null;
      const t = resolve(root.text);
      if (t === null) return null;
      return path === '' ? t : pathOf(t, path);
    };

    const read = (id: Identifier | PropertyAccessExpression, s: State): void => {
      const t = trackedOf(id);
      if (t === null || s === null) return;
      const n = s.get(t);
      if (n !== undefined) result.set(id, n);
    };

    const written = (target: Expression, s: State, n: Narrowing | undefined): State => {
      const t = trackedOf(target);
      if (t === null) return s;
      const root = t.root ?? t;
      const cleared = clearUnder(s, root, t.path ?? '');
      return set(cleared, t, n);
    };

    const callWrites = (e: CallExpression, s: State): State => {
      let after = s;
      const callee = skipParens(e.expression);
      if (isIdentifier(callee)) {
        const refs = references.get(callee.text);
        if (refs !== undefined) {
          e.arguments.forEach((arg, i) => {
            if (refs.has(i)) after = written(arg, after, undefined);
          });
        }
      }
      if (isPropertyAccessExpression(callee) && writers.has(callee.name.text)) {
        after = written(callee.expression, after, undefined);
      }
      return after;
    };

    const assigned = (e: Expression): Narrowing =>
      isUndefinedLiteral(e) ? 'absent' : { sources: [e] };

    const expr = (e: Node | undefined, s: State): State => {
      if (e === undefined || s === null) return s;
      if (isTypeNode(e)) return s;
      if (isIdentifier(e)) {
        read(e, s);
        return s;
      }
      if (isArrowFunction(e) || isFunctionExpression(e)) {
        closure(e, s);
        return s;
      }
      if (isClassExpression(e)) return s;
      if (isParenthesizedExpression(e) || isNonNullExpression(e)) {
        return expr(e.expression, s);
      }
      if (isAsExpression(e) || isSatisfiesExpression(e) || isTypeAssertion(e)) {
        return expr(e.expression, s);
      }
      if (isPropertyAccessExpression(e)) {
        if (e.questionDotToken === undefined) read(e, s);
        return expr(e.expression, s);
      }
      if (isElementAccessExpression(e)) {
        return expr(e.argumentExpression, expr(e.expression, s));
      }
      if (isPrefixUnaryExpression(e) || isPostfixUnaryExpression(e)) {
        const after = expr(e.operand, s);
        return e.operator === SyntaxKind.PlusPlusToken || e.operator === SyntaxKind.MinusMinusToken
          ? written(e.operand, after, undefined)
          : after;
      }
      if (isBinaryExpression(e)) {
        const op = e.operatorToken.kind;
        if (op === SyntaxKind.EqualsToken) {
          const target = skipParens(e.left);
          if (isIdentifier(target) || isPropertyAccessExpression(target)) {
            const after = expr(
              isPropertyAccessExpression(target) ? target.expression : target,
              expr(e.right, s),
            );
            return written(target, after, assigned(e.right));
          }
          return expr(e.right, expr(e.left, s));
        }
        if (op === SyntaxKind.QuestionQuestionEqualsToken) {
          const target = skipParens(e.left);
          const left = expr(e.left, s);
          const after = join(left, expr(e.right, left));
          return written(target, after, assigned(e.right));
        }
        if (op >= SyntaxKind.FirstCompoundAssignment && op <= SyntaxKind.LastCompoundAssignment) {
          const target = skipParens(e.left);
          const after = expr(e.right, expr(e.left, s));
          return written(target, after, undefined);
        }
        if (op === SyntaxKind.AmpersandAmpersandToken) {
          const left = expr(e.left, s);
          const f = facts(e.left);
          return join(expr(e.right, apply(left, f.t)), left);
        }
        if (op === SyntaxKind.BarBarToken) {
          const left = expr(e.left, s);
          const f = facts(e.left);
          return join(expr(e.right, apply(left, f.f)), left);
        }
        if (op === SyntaxKind.QuestionQuestionToken) {
          const left = expr(e.left, s);
          return join(left, expr(e.right, left));
        }
        return expr(e.right, expr(e.left, s));
      }
      if (isConditionalExpression(e)) {
        const c = expr(e.condition, s);
        const f = facts(e.condition);
        return join(expr(e.whenTrue, apply(c, f.t)), expr(e.whenFalse, apply(c, f.f)));
      }
      if (isCallExpression(e) || isNewExpression(e)) {
        let after: State = expr(e.expression, s);
        for (const arg of e.arguments ?? []) after = expr(arg, after);
        return isCallExpression(e) ? callWrites(e, after) : after;
      }
      if (isObjectLiteralExpression(e)) {
        let after: State = s;
        for (const p of e.properties) {
          if (isPropertyAssignment(p)) after = expr(p.initializer, after);
          else if (isShorthandProperty(p)) read(p.name, after);
          else if (isSpreadAssignment(p)) after = expr(p.expression, after);
        }
        return after;
      }
      let after: State = s;
      e.forEachChild((child) => {
        if (isToken(child) && !isIdentifier(child)) return;
        after = expr(child, after);
      });
      return after;
    };

    const declareList = (list: VariableDeclarationList, s: State): State => {
      let after: State = s;
      const isConst = (list.flags & NodeFlags.Const) !== 0;
      for (const d of list.declarations) {
        if (d.initializer !== undefined) after = expr(d.initializer, after);
        if (isIdentifier(d.name)) {
          const t: Tracked = { name: d.name.text, isConst };
          define(d.name.text, t);
          if (d.initializer !== undefined) after = set(after, t, assigned(d.initializer));
          else if (writesUndefinedUnion(d.type)) after = set(after, t, 'absent');
        } else declarePattern(d.name, scopes[scopes.length - 1]!, isConst);
      }
      return after;
    };

    const hoist = (statements: readonly Statement[]): void => {
      for (const st of statements) {
        if (isFunctionDeclaration(st) && st.name !== undefined) define(st.name.text, null);
        if (isClassDeclaration(st) && st.name !== undefined) define(st.name.text, null);
      }
    };

    const block = (statements: readonly Statement[], s: State): State => {
      scopes.push(new Map());
      hoist(statements);
      let after: State = s;
      for (const st of statements) after = stmt(st, after);
      scopes.pop();
      return after;
    };

    const target = (label: string | undefined, loop: boolean): Target => ({
      label,
      loop,
      breaks: [],
      continues: [],
    });

    const findTarget = (label: string | undefined, isContinue: boolean): Target | undefined => {
      for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i]!;
        if (label !== undefined ? t.label === label : isContinue ? t.loop : true) {
          if (isContinue && !t.loop) continue;
          return t;
        }
      }
      return undefined;
    };

    const loop = (
      label: string | undefined,
      entry: State,
      run: (head: State, t: Target) => { back: State; exit: State },
    ): State => {
      let head: State = entry;
      let exit: State = null;
      for (let round = 0; round < 3; round++) {
        const t = target(label, true);
        targets.push(t);
        const r = run(head, t);
        targets.pop();
        exit = joinAll([r.exit, ...t.breaks]);
        const next = joinAll([entry, r.back, ...t.continues]);
        if (equal(next, head)) break;
        head = next;
      }
      return exit;
    };

    const stmt = (st: Statement, s: State, label?: string): State => {
      if (s === null) return null;
      if (isVariableStatement(st)) return declareList(st.declarationList, s);
      // Why: TypeScript's flow reads a bare `discard;` as no exit, so the walk does too (Rule 12.7).
      if (isExpressionStatement(st)) return expr(st.expression, s);
      if (isBlock(st)) return block(st.statements, s);
      if (isIfStatement(st)) {
        const c = expr(st.expression, s);
        const f = facts(st.expression);
        const then = stmt(st.thenStatement, apply(c, f.t));
        const other =
          st.elseStatement !== undefined ? stmt(st.elseStatement, apply(c, f.f)) : apply(c, f.f);
        return join(then, other);
      }
      if (isReturnStatement(st)) {
        expr(st.expression, s);
        return null;
      }
      if (isThrowStatement(st)) {
        expr(st.expression, s);
        return null;
      }
      if (isBreakStatement(st) || isContinueStatement(st)) {
        const isContinue = isContinueStatement(st);
        const t = findTarget(st.label?.text, isContinue);
        if (t !== undefined) (isContinue ? t.continues : t.breaks).push(s);
        return null;
      }
      if (isLabeledStatement(st)) {
        const inner = st.statement;
        if (isIterationStatement(inner, false)) return stmt(inner, s, st.label.text);
        const t = target(st.label.text, false);
        targets.push(t);
        const after = stmt(inner, s);
        targets.pop();
        return joinAll([after, ...t.breaks]);
      }
      if (isWhileStatement(st)) {
        return loop(label, s, (head) => {
          const c = expr(st.expression, head);
          const f = facts(st.expression);
          const back = stmt(st.statement, apply(c, f.t));
          return { back, exit: apply(c, f.f) };
        });
      }
      if (isDoStatement(st)) {
        return loop(label, s, (head, t) => {
          const end = stmt(st.statement, head);
          const c = expr(st.expression, joinAll([end, ...t.continues]));
          const f = facts(st.expression);
          return { back: apply(c, f.t), exit: apply(c, f.f) };
        });
      }
      if (isForStatement(st)) {
        scopes.push(new Map());
        let init: State = s;
        if (st.initializer !== undefined) {
          init = isVariableDeclarationList(st.initializer)
            ? declareList(st.initializer, s)
            : expr(st.initializer, s);
        }
        const exit = loop(label, init, (head, t) => {
          const c = st.condition !== undefined ? expr(st.condition, head) : head;
          const f = st.condition !== undefined ? facts(st.condition) : NO_FACTS;
          const end = stmt(st.statement, apply(c, f.t));
          const back = expr(st.incrementor, joinAll([end, ...t.continues]));
          return { back, exit: st.condition !== undefined ? apply(c, f.f) : null };
        });
        scopes.pop();
        return exit;
      }
      if (isForOfStatement(st) || isForInStatement(st)) {
        const head = expr(st.expression, s);
        scopes.push(new Map());
        if (isVariableDeclarationList(st.initializer)) {
          for (const d of st.initializer.declarations) {
            if (isIdentifier(d.name)) define(d.name.text, null);
            else declarePattern(d.name, scopes[scopes.length - 1]!, true);
          }
        }
        const exit = loop(label, head, (at) => ({ back: stmt(st.statement, at), exit: at }));
        scopes.pop();
        return exit;
      }
      if (isSwitchStatement(st)) {
        const head = expr(st.expression, s);
        const t = target(label, false);
        targets.push(t);
        scopes.push(new Map());
        let fall: State = null;
        let hasDefault = false;
        for (const clause of st.caseBlock.clauses) {
          if (isDefaultClause(clause)) hasDefault = true;
          else expr(clause.expression, head);
          let at = join(head, fall);
          hoist(clause.statements);
          for (const inner of clause.statements) at = stmt(inner, at);
          fall = at;
        }
        scopes.pop();
        targets.pop();
        return joinAll([fall, ...t.breaks, hasDefault ? null : head]);
      }
      if (isFunctionDeclaration(st)) {
        closure(st, s);
        return s;
      }
      if (isClassDeclaration(st)) {
        for (const m of st.members) {
          if (
            (isMethodDeclaration(m) ||
              isConstructorDeclaration(m) ||
              isGetAccessorDeclaration(m) ||
              isSetAccessorDeclaration(m)) &&
            m.body !== undefined
          ) {
            closure(m, s);
          }
        }
        return s;
      }
      return s;
    };

    const start: State = new Map(outer);
    if (isBlock(body)) block(body.statements, start);
    else expr(body, start);
  };

  const visit = (node: Node): void => {
    if (
      (isFunctionDeclaration(node) ||
        isMethodDeclaration(node) ||
        isConstructorDeclaration(node) ||
        isGetAccessorDeclaration(node) ||
        isSetAccessorDeclaration(node)) &&
      node.body !== undefined
    ) {
      walkFunction(node, [], new Map());
      return;
    }
    if ((isArrowFunction(node) || isFunctionExpression(node)) && node.body !== undefined) {
      walkFunction(node, [], new Map());
      return;
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return result;
}

function declarePattern(
  pattern: BindingName,
  into: Map<string, Tracked | null>,
  isConst: boolean,
): void {
  const each = (n: Node): void => {
    if (isBindingElement(n) && n.name !== undefined && isIdentifier(n.name)) {
      into.set(n.name.text, { name: n.name.text, isConst });
    }
    n.forEachChild(each);
  };
  each(pattern);
}
