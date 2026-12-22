import ts from 'typescript';
import { namespaceMemberCallee } from '../file-function.js';
import { calleeAt } from './callee-at.js';
import { callbackSources, type Source } from './callback-sources.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';
import { writtenTypeText } from './written-syntax.js';

export type ParameterSources = 'declared' | 'callback' | 'escapes' | readonly Source[];

type Callable = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

const ARRAY_CALLBACKS: ReadonlySet<string> = new Set([
  'map',
  'forEach',
  'some',
  'every',
  'reduce',
  'findIndex',
  'findLastIndex',
]);

type Member = ts.MethodDeclaration | ts.SetAccessorDeclaration;

type CallSites =
  'escapes' | { readonly lists: readonly (readonly ts.Expression[])[]; readonly callback: boolean };

interface FileSources {
  readonly parameters: Map<ts.ParameterDeclaration, ParameterSources>;
  readonly sites: Map<ts.Node, CallSites>;
}

const sourcesOf = new WeakMap<ts.SourceFile, FileSources>();

function fileSources(sourceFile: ts.SourceFile): FileSources {
  let known = sourcesOf.get(sourceFile);
  if (known === undefined)
    sourcesOf.set(sourceFile, (known = { parameters: new Map(), sites: new Map() }));
  return known;
}

export function parameterSources(
  p: ts.ParameterDeclaration,
  sourceFile: ts.SourceFile,
): ParameterSources {
  const memo = fileSources(sourceFile).parameters;
  let known = memo.get(p);
  if (known === undefined) memo.set(p, (known = sourcesOfParameter(p, sourceFile)));
  return known;
}

function carriesOrigin(p: ts.ParameterDeclaration, sourceFile: ts.SourceFile): boolean {
  const written = writtenTypeText(p, sourceFile);
  if (written === undefined) return true;
  return typeParametersAround(p.parent).some((t) => t.name.text === written);
}

function typeParametersAround(f: ts.Node): readonly ts.TypeParameterDeclaration[] {
  const own = (f as ts.SignatureDeclaration).typeParameters ?? [];
  return ts.isClassLike(f.parent) ? [...own, ...(f.parent.typeParameters ?? [])] : own;
}

export function isArrayCallback(f: ts.Node): boolean {
  const up = skipParenUp(f);
  const call = up.parent;
  if (!ts.isCallExpression(call)) return false;
  const callee = call.expression;
  if (ts.isPropertyAccessExpression(callee)) {
    return call.arguments[0] === up && ARRAY_CALLBACKS.has(callee.name.text);
  }
  return ts.isIdentifier(callee) && callee.text === 'zip' && call.arguments[2] === up;
}

function boundName(f: ts.SignatureDeclaration): ts.Identifier | undefined {
  if (ts.isFunctionDeclaration(f)) return f.name;
  if (!ts.isArrowFunction(f) && !ts.isFunctionExpression(f)) return undefined;
  const d = f.parent;
  return ts.isVariableDeclaration(d) && d.initializer === f && ts.isIdentifier(d.name)
    ? d.name
    : undefined;
}

function namesAnother(id: ts.Identifier): boolean {
  const parent = id.parent;
  if (ts.isShorthandPropertyAssignment(parent)) return false;
  return (
    (parent as { readonly name?: ts.Node }).name === id ||
    ts.isTypeQueryNode(parent) ||
    ts.isTypeReferenceNode(parent) ||
    ts.isQualifiedName(parent)
  );
}

function sourcesOfParameter(
  p: ts.ParameterDeclaration,
  sourceFile: ts.SourceFile,
): ParameterSources {
  if (!carriesOrigin(p, sourceFile)) return 'declared';
  const f = p.parent;
  if (p.dotDotDotToken !== undefined) return 'escapes';
  if ((ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && isArrayCallback(f)) {
    const sources = callbackSources(f, f.parameters.indexOf(p));
    return sources === 'whitelisted' ? 'callback' : sources;
  }
  const name = boundName(f);
  const member = classMember(f);
  if (name === undefined && member === undefined) {
    return typedByCallee(f, f.parameters.indexOf(p), sourceFile) ? 'declared' : 'escapes';
  }
  const memo = fileSources(sourceFile).sites;
  let sites = memo.get(f);
  if (sites === undefined) {
    sites =
      member === undefined
        ? callSitesOf(f as Callable, name!, sourceFile)
        : memberSitesOf(member, sourceFile);
    memo.set(f, sites);
  }
  if (sites === 'escapes') return 'escapes';
  const index = (f as ts.SignatureDeclaration).parameters.indexOf(p);
  const sources: ts.Expression[] = [];
  for (const list of sites.lists) {
    if (list.slice(0, index + 1).some(ts.isSpreadElement)) return 'escapes';
    if (index < list.length) sources.push(list[index]!);
  }
  return sites.callback && sources.length === 0 ? 'callback' : sources;
}

function callSitesOf(
  callable: Callable,
  name: ts.Identifier,
  sourceFile: ts.SourceFile,
): CallSites {
  const inside = callable.body ?? callable;
  if (calleeAt(name.text, inside, Infinity) !== callable) return 'escapes';
  const lists: (readonly ts.Expression[])[] = [];
  let callback = false;
  for (const id of identifiersNamed(sourceFile, name.text)) {
    if (id === name) continue;
    const parent = id.parent;
    if (ts.isExportSpecifier(parent) || ts.isExportAssignment(parent)) continue;
    const access = ts.isPropertyAccessExpression(parent) && parent.name === id ? parent : undefined;
    const isMember = access !== undefined && namespaceMemberCallee(access) === callable;
    if (!isMember && namesAnother(id)) continue;
    if (!isMember && calleeAt(name.text, id, Infinity) !== callable) continue;
    const up = skipParenUp(isMember ? access : id);
    const call = up.parent;
    if (
      ts.isCallExpression(call) &&
      call.expression === up &&
      call.questionDotToken === undefined
    ) {
      lists.push(call.arguments);
      continue;
    }
    if (isArrayCallback(id)) {
      callback = true;
      continue;
    }
    return 'escapes';
  }
  return { lists, callback };
}

function calleesOf(call: ts.CallExpression, sourceFile: ts.SourceFile): ts.SignatureDeclaration[] {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) {
    const f = calleeAt(callee.text, callee, Infinity);
    return f === undefined ? [] : [f];
  }
  if (!ts.isPropertyAccessExpression(callee)) return [];
  const ofNamespace = namespaceMemberCallee(callee);
  if (ofNamespace !== undefined) return [ofNamespace];
  const declared = identifiersNamed(sourceFile, callee.name.text).filter(
    (id) =>
      !ts.isPropertyAccessExpression(id.parent) &&
      (id.parent as { readonly name?: ts.Node }).name === id,
  );
  const members = declared.flatMap((id) => {
    const m = classMember(id.parent);
    return m !== undefined && ts.isMethodDeclaration(m) ? [m] : [];
  });
  return members.length === declared.length ? members : [];
}

function typedByCallee(f: ts.Node, index: number, sourceFile: ts.SourceFile): boolean {
  const up = skipParenUp(f);
  const call = up.parent;
  if (!ts.isCallExpression(call)) return false;
  const at = call.arguments.indexOf(up as ts.Expression);
  const callees = at < 0 ? [] : calleesOf(call, sourceFile);
  return (
    callees.length > 0 &&
    callees.every((callee) => {
      const type = callee.parameters[at]?.type;
      if (type === undefined || !ts.isFunctionTypeNode(type)) return false;
      const written = type.parameters[index]?.type?.getText(sourceFile);
      const generic = [...typeParametersAround(callee), ...(type.typeParameters ?? [])];
      return written !== undefined && !generic.some((t) => t.name.text === written);
    })
  );
}

function classMember(f: ts.Node): Member | undefined {
  return (ts.isMethodDeclaration(f) || ts.isSetAccessorDeclaration(f)) &&
    ts.isClassLike(f.parent) &&
    ts.isIdentifier(f.name)
    ? f
    : undefined;
}

const COUNTERS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PlusPlusToken,
  ts.SyntaxKind.MinusMinusToken,
]);

function writtenAround(user: ts.Node, up: ts.Node): 'plain' | 'other' | undefined {
  if (ts.isBinaryExpression(user) && user.left === up) {
    const k = user.operatorToken.kind;
    if (k === ts.SyntaxKind.EqualsToken) return 'plain';
    return k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment
      ? 'other'
      : undefined;
  }
  if (
    (ts.isPrefixUnaryExpression(user) || ts.isPostfixUnaryExpression(user)) &&
    COUNTERS.has(user.operator)
  ) {
    return 'other';
  }
  const pattern =
    ts.isArrayLiteralExpression(user) ||
    ts.isPropertyAssignment(user) ||
    ts.isShorthandPropertyAssignment(user) ||
    ts.isSpreadElement(user) ||
    ts.isForOfStatement(user) ||
    ts.isForInStatement(user);
  return pattern ? 'other' : undefined;
}

function memberSitesOf(m: Member, sourceFile: ts.SourceFile): CallSites {
  const lists: (readonly ts.Expression[])[] = [];
  for (const id of identifiersNamed(sourceFile, (m.name as ts.Identifier).text)) {
    const parent = id.parent;
    if (ts.isBindingElement(parent) || ts.isShorthandPropertyAssignment(parent)) return 'escapes';
    if (!ts.isPropertyAccessExpression(parent) || parent.name !== id) continue;
    const up = skipParenUp(parent);
    const user = up.parent;
    if (ts.isMethodDeclaration(m)) {
      if (
        ts.isCallExpression(user) &&
        user.expression === up &&
        user.questionDotToken === undefined
      ) {
        lists.push(user.arguments);
        continue;
      }
      return 'escapes';
    }
    const written = writtenAround(user, up);
    if (written === 'other') return 'escapes';
    if (written === 'plain') lists.push([(user as ts.BinaryExpression).right]);
  }
  return { lists, callback: false };
}
