import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  SourceFile,
  Statement,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isBindingElement,
  isBlock,
  isBreakStatement,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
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
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import { writesUndefinedUnion } from './optional.js';
import { isShorthandProperty } from './syntax/shorthand-property.js';

interface Tracked {
  readonly name: string;
}

type State = ReadonlySet<Tracked> | null;

interface Target {
  readonly label: string | undefined;
  readonly loop: boolean;
  readonly breaks: State[];
  readonly continues: State[];
}

const join = (a: State, b: State): State => {
  if (a === null) return b;
  if (b === null) return a;
  const out = new Set<Tracked>();
  for (const t of a) if (b.has(t)) out.add(t);
  return out;
};

const joinAll = (states: readonly State[]): State =>
  states.reduce<State>((acc, s) => join(acc, s), null);

const add = (s: State, t: Tracked): State => {
  if (s === null) return s;
  const out = new Set(s);
  out.add(t);
  return out;
};

export function checkDefiniteAssignment(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const said = new Set<string>();
  const report = (node: Node, message: string): void => {
    const key = `${String(node.getStart(sourceFile))}|${message}`;
    if (said.has(key)) return;
    said.add(key);
    diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNASSIGNED_READ));
  };

  const walkFunction = (fn: FunctionLikeDeclaration): void => {
    const body = fn.body;
    if (body === undefined) return;
    const scopes: Map<string, Tracked | null>[] = [new Map()];
    for (const p of fn.parameters) {
      if (isIdentifier(p.name)) scopes[0]!.set(p.name.text, null);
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

    const read = (id: Identifier, s: State): void => {
      const t = resolve(id.text);
      if (t === null || s === null) return;
      if (s.has(t)) return;
      report(
        id,
        `"${t.name}" is read here before it is assigned on every path. Assign it before ` +
          `this read, or declare it with a value (Rule 7.6).`,
      );
    };

    const assignedBy = (e: Expression): Tracked | null => {
      let x = e;
      while (isParenthesizedExpression(x)) x = x.expression;
      return isIdentifier(x) ? resolve(x.text) : null;
    };

    const expr = (e: Node | undefined, s: State): State => (e === undefined ? s : exprOf(e, s));

    const exprOf = (e: Node | undefined, s: State): State => {
      if (e === undefined || s === null) return s;
      if (isTypeNode(e)) return s;
      if (isIdentifier(e)) {
        read(e, s);
        return s;
      }
      if (isArrowFunction(e) || isFunctionExpression(e) || isClassExpression(e)) {
        return s;
      }
      if (isParenthesizedExpression(e) || isNonNullExpression(e)) {
        return expr(e.expression, s);
      }
      if (isAsExpression(e) || isSatisfiesExpression(e) || isTypeAssertion(e)) {
        return expr(e.expression, s);
      }
      if (isPropertyAccessExpression(e)) return expr(e.expression, s);
      if (isElementAccessExpression(e)) {
        return expr(e.argumentExpression, expr(e.expression, s));
      }
      if (isBinaryExpression(e)) {
        const op = e.operatorToken.kind;
        if (op === SyntaxKind.EqualsToken) {
          const target = assignedBy(e.left);
          if (target !== null) return add(expr(e.right, s), target);
          if (isArrayLiteralExpression(e.left) || isObjectLiteralExpression(e.left)) {
            let after: State = expr(e.right, s);
            const each = (n: Node): void => {
              if (isIdentifier(n)) {
                const t = resolve(n.text);
                if (t !== null) after = add(after, t);
                return;
              }
              n.forEachChild(each);
            };
            each(e.left);
            return after;
          }
          return expr(e.right, expr(e.left, s));
        }
        if (
          op === SyntaxKind.AmpersandAmpersandToken ||
          op === SyntaxKind.BarBarToken ||
          op === SyntaxKind.QuestionQuestionToken
        ) {
          const left = expr(e.left, s);
          return join(left, expr(e.right, left));
        }
        return expr(e.right, expr(e.left, s));
      }
      if (isConditionalExpression(e)) {
        const c = expr(e.condition, s);
        return join(expr(e.whenTrue, c), expr(e.whenFalse, c));
      }
      if (isCallExpression(e) || isNewExpression(e)) {
        let after: State = expr(e.expression, s);
        for (const arg of e.arguments ?? []) after = expr(arg, after);
        return after;
      }
      if (isObjectLiteralExpression(e)) {
        let after: State = s;
        for (const p of e.properties) {
          if (isPropertyAssignment(p)) after = expr(p.initializer, after);
          else if (isShorthandProperty(p)) {
            read(p.name, after);
          } else if (isSpreadAssignment(p)) after = expr(p.expression, after);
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
      for (const d of list.declarations) {
        if (d.initializer !== undefined) after = expr(d.initializer, after);
        if (isIdentifier(d.name)) {
          if (
            d.initializer === undefined &&
            (list.flags & NodeFlags.Const) === 0 &&
            !writesUndefinedUnion(d.type)
          ) {
            define(d.name.text, { name: d.name.text });
          } else define(d.name.text, null);
        } else {
          const each = (n: Node): void => {
            if (isBindingElement(n) && n.name !== undefined && isIdentifier(n.name)) {
              define(n.name.text, null);
            }
            n.forEachChild(each);
          };
          each(d.name);
        }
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
      run: (t: Target) => { exit: State },
    ): { exit: State; t: Target } => {
      const t = target(label, true);
      targets.push(t);
      const { exit } = run(t);
      targets.pop();
      return { exit: joinAll([exit, ...t.breaks]), t };
    };

    const stmt = (st: Statement, s: State, label?: string): State => {
      if (s === null) return null;
      if (isVariableStatement(st)) return declareList(st.declarationList, s);
      if (isExpressionStatement(st)) return expr(st.expression, s);
      if (isBlock(st)) return block(st.statements, s);
      if (isIfStatement(st)) {
        const c = expr(st.expression, s);
        const then = stmt(st.thenStatement, c);
        const other = st.elseStatement !== undefined ? stmt(st.elseStatement, c) : c;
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
        const head = expr(st.expression, s);
        return loop(label, (t) => {
          const end = stmt(st.statement, head);
          stmt(st.statement, join(head, end));
          return { exit: joinAll([head, end, ...t.continues]) };
        }).exit;
      }
      if (isDoStatement(st)) {
        let cond: State = null;
        const { exit } = loop(label, (t) => {
          const end = stmt(st.statement, s);
          cond = expr(st.expression, joinAll([end, ...t.continues]));
          stmt(st.statement, join(s, cond));
          return { exit: cond };
        });
        return exit;
      }
      if (isForStatement(st)) {
        scopes.push(new Map());
        let init: State = s;
        if (st.initializer !== undefined) {
          init = isVariableDeclarationList(st.initializer)
            ? declareList(st.initializer, s)
            : expr(st.initializer, s);
        }
        const head = st.condition !== undefined ? expr(st.condition, init) : init;
        const { exit } = loop(label, (t) => {
          const end = stmt(st.statement, head);
          const next = expr(st.incrementor, joinAll([end, ...t.continues]));
          stmt(st.statement, join(head, next));
          return { exit: st.condition !== undefined ? joinAll([head, next]) : null };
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
          }
        }
        const { exit } = loop(label, (t) => {
          const end = stmt(st.statement, head);
          stmt(st.statement, join(head, end));
          return { exit: joinAll([head, end, ...t.continues]) };
        });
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
      if (isFunctionDeclaration(st) || isClassDeclaration(st)) return s;
      return s;
    };

    const start: State = new Set<Tracked>();
    if (isBlock(body)) block(body.statements, start);
    else expr(body, start);
  };

  const visit = (node: Node): void => {
    if (
      (isFunctionDeclaration(node) ||
        isMethodDeclaration(node) ||
        isConstructorDeclaration(node) ||
        isGetAccessorDeclaration(node) ||
        isSetAccessorDeclaration(node) ||
        isFunctionExpression(node) ||
        isArrowFunction(node)) &&
      node.body !== undefined
    ) {
      walkFunction(node);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
}
