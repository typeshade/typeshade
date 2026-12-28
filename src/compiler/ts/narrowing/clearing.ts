import { SyntaxKind } from 'typescript/ast';
import type { ClassLikeDeclaration, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isCallExpression,
  isClassLikeDeclaration,
  isConditionalExpression,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportClause,
  isImportSpecifier,
  isMethodDeclaration,
  isNewExpression,
  isNonNullExpression,
  isObjectLiteralExpression,
  isArrayLiteralExpression,
  isParameterDeclaration,
  isElementAccessExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPrivateIdentifier,
  isStringLiteral,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSetAccessorDeclaration,
  isTypeNode,
  isVariableDeclaration,
  isBindingElement,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { ownLists } from './own-lists.js';
import { isPlainName } from './plain-name.js';
import { rootOf, skipParens } from './paths.js';

export const AN_ELEMENT = '[]';
export const ANYTHING = '*';

export interface Stores {
  readonly names: ReadonlySet<string>;
  readonly absent: ReadonlySet<string>;
  readonly cleared: ReadonlySet<string>;
  readonly emptied: ReadonlySet<string>;
  readonly locals: ReadonlySet<string>;
  readonly inside: ReadonlySet<string>;
}

interface Scan {
  readonly names: Set<string>;
  readonly absent: Set<string>;
  readonly cleared: Set<string>;
  readonly emptied: Set<string>;
  readonly locals: Set<string>;
  readonly runs: Set<string>;
  runsAny: boolean;
  readonly inside: Set<string>;
}

interface Index {
  readonly bodies: ReadonlyMap<string, readonly Node[]>;
  readonly unknown: ReadonlySet<string>;
  readonly accessors: ReadonlySet<string>;
  readonly held: ReadonlySet<string>;
  readonly own: ReadonlySet<string>;
  readonly imported: ReadonlySet<string>;
  readonly scans: Map<string, Scan>;
  readonly at: Map<Node, Stores>;
}

const GIVES_AN_OPERAND: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.QuestionQuestionToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.EqualsToken,
  SyntaxKind.CommaToken,
]);

const RUNS_ITS_ARGUMENT: ReadonlySet<string> = new Set([
  'every',
  'filter',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'flatMap',
  'forEach',
  'map',
  'reduce',
  'reduceRight',
  'some',
  'sort',
]);

const WRITES_ITS_LIST: ReadonlySet<string> = new Set([
  'add',
  'clear',
  'copyWithin',
  'delete',
  'fill',
  'pop',
  'push',
  'reverse',
  'set',
  'shift',
  'sort',
  'splice',
  'unshift',
]);

const indexes = fileRunTable<Index>();

const isFunction = (n: Node): boolean => isArrowFunction(n) || isFunctionExpression(n);

const unwrapped = (e: Expression): Expression => {
  let x = skipParens(e);
  while (isNonNullExpression(x)) x = skipParens(x.expression);
  return x;
};

const emptyScan = (): Scan => ({
  names: new Set(),
  absent: new Set(),
  cleared: new Set(),
  emptied: new Set(),
  locals: new Set(),
  runs: new Set(),
  runsAny: false,
  inside: new Set(),
});

function givesOneOf(e: Expression, names: { has(name: string): boolean }): boolean {
  const x = unwrapped(e);
  if (isConditionalExpression(x))
    return givesOneOf(x.whenTrue, names) || givesOneOf(x.whenFalse, names);
  if (isPropertyAccessExpression(x)) return names.has(x.name.text);
  return isIdentifier(x) ? names.has(x.text) : isFunction(x);
}

function classParts(c: ClassLikeDeclaration): Node[] {
  const parts: Node[] = [];
  for (const h of c.heritageClauses ?? [])
    if (h.token === SyntaxKind.ExtendsKeyword)
      for (const t of h.types) parts.push('expression' in t ? t.expression : t.typeName);
  for (const m of c.members)
    if (isConstructorDeclaration(m)) parts.push(m);
    else if (isPropertyDeclaration(m) && m.initializer !== undefined && !isFunction(m.initializer))
      parts.push(m.initializer);
  return parts;
}

const nameOf = (n: Node): string =>
  isIdentifier(n) || isPrivateIdentifier(n) || isStringLiteral(n) ? n.text : n.getText();

function indexOf(sourceFile: SourceFile): Index {
  const bodies = new Map<string, Node[]>();
  const unknown = new Set<string>();
  const accessors = new Set<string>();
  const held = new Set<string>();
  const imported = new Set<string>();
  const given: (readonly [string, Expression])[] = [];
  const body = (name: Node | undefined, nodes: readonly Node[]): void => {
    if (name === undefined) return;
    const text = nameOf(name);
    bodies.set(text, [...(bodies.get(text) ?? []), ...nodes]);
  };
  const visit = (n: Node): void => {
    if (isFunctionDeclaration(n) || isMethodDeclaration(n)) {
      const defaults = n.parameters.flatMap((p) => p.initializer ?? []);
      if (n.body !== undefined) body(n.name, [n.body, ...defaults]);
    } else if (isGetAccessorDeclaration(n) || isSetAccessorDeclaration(n)) {
      accessors.add(nameOf(n.name!));
      if (n.body !== undefined) body(n.name, [n.body]);
    } else if (isClassLikeDeclaration(n)) {
      body(n.name, classParts(n));
    } else if (
      isVariableDeclaration(n) ||
      isPropertyAssignment(n) ||
      isPropertyDeclaration(n) ||
      isParameterDeclaration(n) ||
      (isBindingElement(n) && n.name !== undefined)
    ) {
      const init = n.initializer;
      if (init !== undefined && isFunction(unwrapped(init))) body(n.name, [unwrapped(init)]);
      else unknown.add(nameOf(n.name!));
      const type = isPropertyAssignment(n) || isBindingElement(n) ? undefined : n.type;
      if (type !== undefined && isFunctionTypeNode(type)) held.add(nameOf(n.name!));
      else if (init !== undefined) given.push([nameOf(n.name!), init]);
    } else if (isPropertySignatureDeclaration(n) || isImportSpecifier(n) || isImportClause(n)) {
      if (n.name !== undefined) {
        unknown.add(nameOf(n.name!));
        if (!isPropertySignatureDeclaration(n)) imported.add(nameOf(n.name!));
      }
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  const functions = { has: (name: string): boolean => bodies.has(name) || held.has(name) };
  for (const [name, init] of given) if (givesOneOf(init, functions)) held.add(name);
  return {
    bodies,
    unknown,
    accessors,
    held,
    own: ownLists(sourceFile, bodies),
    imported,
    scans: new Map(),
    at: new Map(),
  };
}

function indexFor(sourceFile: SourceFile): Index {
  let index = indexes.get(sourceFile);
  if (index === undefined) indexes.set(sourceFile, (index = indexOf(sourceFile)));
  return index;
}

function mayBeAbsent(e: Expression, index: Index): boolean {
  const x = skipParens(e);
  if (isConditionalExpression(x))
    return mayBeAbsent(x.whenTrue, index) || mayBeAbsent(x.whenFalse, index);
  if (isBinaryExpression(x))
    return GIVES_AN_OPERAND.has(x.operatorToken.kind) && mayBeAbsent(x.right, index);
  if (isCallExpression(x)) {
    const callee = skipParens(x.expression);
    return !(
      isIdentifier(callee) &&
      !index.bodies.has(callee.text) &&
      !index.unknown.has(callee.text)
    );
  }
  return !(
    x.kind === SyntaxKind.NumericLiteral ||
    x.kind === SyntaxKind.TrueKeyword ||
    x.kind === SyntaxKind.FalseKeyword ||
    x.kind === SyntaxKind.PrefixUnaryExpression ||
    isNewExpression(x) ||
    isFunction(x) ||
    isObjectLiteralExpression(x) ||
    isArrayLiteralExpression(x)
  );
}

function scan(root: Node, index: Index): Scan {
  const out = emptyScan();
  const constructs = isConstructorDeclaration(root);
  const writesElementOf = (list: Expression): void => {
    const x = unwrapped(list);
    if (!isIdentifier(x) || !index.own.has(x.text)) out.inside.add(AN_ELEMENT);
  };
  const writesInside = (e: Expression): void => {
    const x = unwrapped(e);
    if (isPropertyAccessExpression(x)) out.inside.add(x.name.text);
    else if (isElementAccessExpression(x)) writesElementOf(x.expression);
  };
  const stores = (
    absent: Set<string>,
    name: string,
    place: string,
    value: Expression | undefined,
  ): void => {
    if (value !== undefined && !mayBeAbsent(value, index)) return;
    absent.add(name);
    if (value === undefined || !isPlainName(value)) out.emptied.add(place);
  };
  const target = (e: Expression, value: Expression | undefined): void => {
    const x = unwrapped(e);
    if (isPropertyAccessExpression(x)) {
      if (constructs && x.expression.kind === SyntaxKind.ThisKeyword) return;
      out.names.add(x.name.text);
      writesInside(x);
      stores(out.absent, x.name.text, `.${x.name.text}`, value);
    } else if (isIdentifier(x)) {
      out.names.add(x.text);
      out.locals.add(x.text);
      stores(out.cleared, x.text, x.text, value);
    } else if (isElementAccessExpression(x)) writesInside(x);
    else if (isArrayLiteralExpression(x) || isObjectLiteralExpression(x)) everyTargetIn(x);
  };
  const everyTargetIn = (n: Node): void => {
    if (isPropertyAccessExpression(n) || isElementAccessExpression(n) || isIdentifier(n))
      target(n, undefined);
    else n.forEachChild(everyTargetIn);
  };
  const visit = (n: Node): void => {
    if (isTypeNode(n) || isClassLikeDeclaration(n)) return;
    if (n !== root && isFunctionDeclaration(n)) return;
    if (isVariableDeclaration(n)) {
      if (n.initializer !== undefined && !isFunction(unwrapped(n.initializer)))
        visit(n.initializer);
      return;
    }
    if (isIdentifier(n) || isPrivateIdentifier(n)) {
      if (index.bodies.has(n.text)) out.runs.add(n.text);
      return;
    }
    if (isBinaryExpression(n)) {
      const op = n.operatorToken.kind;
      if (op >= SyntaxKind.FirstAssignment && op <= SyntaxKind.LastAssignment)
        target(n.left, n.right);
    }
    if (
      (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
      (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
    )
      writesInside(n.operand);
    if (isCallExpression(n)) {
      const callee = unwrapped(n.expression);
      if (isPropertyAccessExpression(callee) && WRITES_ITS_LIST.has(callee.name.text))
        writesElementOf(callee.expression);
      const root = rootOf(callee);
      if (root !== undefined && index.imported.has(root.text)) out.inside.add(ANYTHING);
      const name = isIdentifier(callee)
        ? callee.text
        : isPropertyAccessExpression(callee)
          ? callee.name.text
          : undefined;
      if (name === undefined || index.unknown.has(name)) out.runsAny = true;
      const walks = isPropertyAccessExpression(callee) && RUNS_ITS_ARGUMENT.has(callee.name.text);
      const first = n.arguments[0] && unwrapped(n.arguments[0]);
      if (walks && first !== undefined && !isFunction(first))
        out.runsAny ||= !isIdentifier(first) || !index.bodies.has(first.text);
      for (const a of n.arguments) {
        const given = unwrapped(a);
        if (isIdentifier(given) && index.held.has(given.text)) out.runsAny = true;
      }
    }
    n.forEachChild(visit);
  };
  visit(root);
  return out;
}

function storesOf(root: Node, index: Index): Stores {
  const names = new Set<string>();
  const absent = new Set<string>();
  const cleared = new Set<string>();
  const emptied = new Set<string>();
  const locals = new Set<string>();
  const seen = new Set<string>();
  const queue: string[] = [];
  const inside = new Set<string>();
  const add = (found: Scan): void => {
    for (const n of found.names) names.add(n);
    for (const n of found.absent) absent.add(n);
    for (const n of found.cleared) cleared.add(n);
    for (const n of found.emptied) emptied.add(n);
    for (const n of found.locals) locals.add(n);
    for (const n of found.inside) inside.add(n);
    for (const name of found.runsAny ? index.bodies.keys() : found.runs)
      if (!seen.has(name)) {
        seen.add(name);
        queue.push(name);
      }
  };
  add(scan(root, index));
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) add(scanOf(name, index));
  return { names, absent, cleared, emptied, locals, inside };
}

function scanOf(name: string, index: Index): Scan {
  let whole = index.scans.get(name);
  if (whole === undefined) {
    whole = emptyScan();
    for (const part of index.bodies.get(name)!) {
      const found = scan(part, index);
      for (const n of found.names) whole.names.add(n);
      for (const n of found.absent) whole.absent.add(n);
      for (const n of found.cleared) whole.cleared.add(n);
      for (const n of found.emptied) whole.emptied.add(n);
      for (const n of found.locals) whole.locals.add(n);
      for (const n of found.runs) whole.runs.add(n);
      whole.runsAny ||= found.runsAny;
      for (const n of found.inside) whole.inside.add(n);
    }
    index.scans.set(name, whole);
  }
  return whole;
}

export function storesAt(node: Node, sourceFile: SourceFile): Stores {
  const index = indexFor(sourceFile);
  let stores = index.at.get(node);
  if (stores === undefined) index.at.set(node, (stores = storesOf(node, index)));
  return stores;
}

export const isAccessor = (name: string, sourceFile: SourceFile): boolean =>
  indexFor(sourceFile).accessors.has(name);
