import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  BinaryExpression,
  CallExpression,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  MethodDeclaration,
  Node,
  ParameterDeclaration,
  SetAccessorDeclaration,
  SignatureDeclaration,
  SourceFile,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isCallExpression,
  isClassLikeDeclaration,
  isExportAssignment,
  isExportSpecifier,
  isForInStatement,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isIdentifier,
  isMethodDeclaration,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isQualifiedName,
  isSetAccessorDeclaration,
  isShorthandPropertyAssignment,
  isSpreadElement,
  isTypeQueryNode,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { memberCalling, namespaceMemberCallee } from '../file-function.js';
import { calleeAt } from './callee-at.js';
import { callbackSources, type Source } from './callback-sources.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';
import { writtenTypeText } from './written-syntax.js';
import { fileRunTable } from '../source-file/run-state.js';

export type ParameterSources = 'declared' | 'callback' | 'escapes' | readonly Source[];

type Callable = FunctionDeclaration | ArrowFunction | FunctionExpression;

const ARRAY_CALLBACKS: ReadonlySet<string> = new Set([
  'map',
  'forEach',
  'some',
  'every',
  'reduce',
  'findIndex',
  'findLastIndex',
]);

type Member = MethodDeclaration | SetAccessorDeclaration;

type CallSites =
  'escapes' | { readonly lists: readonly (readonly Expression[])[]; readonly callback: boolean };

interface FileSources {
  readonly parameters: Map<ParameterDeclaration, ParameterSources>;
  readonly sites: Map<Node, CallSites>;
}

const sourcesOf = fileRunTable<FileSources>();

function fileSources(sourceFile: SourceFile): FileSources {
  let known = sourcesOf.get(sourceFile);
  if (known === undefined)
    sourcesOf.set(sourceFile, (known = { parameters: new Map(), sites: new Map() }));
  return known;
}

export function parameterSources(
  p: ParameterDeclaration,
  sourceFile: SourceFile,
): ParameterSources {
  const memo = fileSources(sourceFile).parameters;
  let known = memo.get(p);
  if (known === undefined) memo.set(p, (known = sourcesOfParameter(p, sourceFile)));
  return known;
}

function carriesOrigin(p: ParameterDeclaration, sourceFile: SourceFile): boolean {
  const written = writtenTypeText(p, sourceFile);
  if (written === undefined) return true;
  return typeParametersAround(p.parent).some((t) => t.name.text === written);
}

function typeParametersAround(f: Node): readonly TypeParameterDeclaration[] {
  const own = (f as SignatureDeclaration).typeParameters ?? [];
  return isClassLikeDeclaration(f.parent) ? [...own, ...(f.parent.typeParameters ?? [])] : own;
}

export function isArrayCallback(f: Node): boolean {
  const up = skipParenUp(f);
  const call = up.parent;
  if (!isCallExpression(call)) return false;
  const callee = call.expression;
  if (isPropertyAccessExpression(callee)) {
    return call.arguments[0] === up && ARRAY_CALLBACKS.has(callee.name.text);
  }
  return isIdentifier(callee) && callee.text === 'zip' && call.arguments[2] === up;
}

function boundName(f: SignatureDeclaration): Identifier | undefined {
  if (isFunctionDeclaration(f)) return f.name;
  if (!isArrowFunction(f) && !isFunctionExpression(f)) return undefined;
  const d = f.parent;
  return isVariableDeclaration(d) && d.initializer === f && isIdentifier(d.name)
    ? d.name
    : undefined;
}

function namesAnother(id: Identifier): boolean {
  const parent = id.parent;
  if (isShorthandPropertyAssignment(parent)) return false;
  return (
    (parent as { readonly name?: Node }).name === id ||
    isTypeQueryNode(parent) ||
    isTypeReferenceNode(parent) ||
    isQualifiedName(parent)
  );
}

function sourcesOfParameter(p: ParameterDeclaration, sourceFile: SourceFile): ParameterSources {
  if (!carriesOrigin(p, sourceFile)) return 'declared';
  const f = p.parent as SignatureDeclaration;
  if (p.dotDotDotToken !== undefined) return 'escapes';
  if ((isArrowFunction(f) || isFunctionExpression(f)) && isArrayCallback(f)) {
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
  const index = (f as SignatureDeclaration).parameters.indexOf(p);
  const sources: Expression[] = [];
  for (const list of sites.lists) {
    if (list.slice(0, index + 1).some(isSpreadElement)) return 'escapes';
    if (index < list.length) sources.push(list[index]!);
  }
  return sites.callback && sources.length === 0 ? 'callback' : sources;
}

function callSitesOf(callable: Callable, name: Identifier, sourceFile: SourceFile): CallSites {
  const inside = callable.body ?? callable;
  if (calleeAt(name.text, inside, Infinity) !== callable) return 'escapes';
  const lists: (readonly Expression[])[] = [];
  let callback = false;
  for (const id of identifiersNamed(sourceFile, name.text)) {
    if (id === name) continue;
    const parent = id.parent;
    if (isExportSpecifier(parent) || isExportAssignment(parent)) continue;
    const access = memberCalling(id, callable);
    if (access === undefined && namesAnother(id)) continue;
    if (access === undefined && calleeAt(name.text, id, Infinity) !== callable) continue;
    const up = skipParenUp(access ?? id);
    const call = up.parent;
    if (isCallExpression(call) && call.expression === up && call.questionDotToken === undefined) {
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

function calleesOf(call: CallExpression, sourceFile: SourceFile): SignatureDeclaration[] {
  const callee = call.expression;
  if (isIdentifier(callee)) {
    const f = calleeAt(callee.text, callee, Infinity);
    return f === undefined ? [] : [f];
  }
  if (!isPropertyAccessExpression(callee)) return [];
  const ofNamespace = namespaceMemberCallee(callee);
  if (ofNamespace !== undefined) return [ofNamespace];
  const declared = identifiersNamed(sourceFile, callee.name.text).filter(
    (id) =>
      !isPropertyAccessExpression(id.parent) && (id.parent as { readonly name?: Node }).name === id,
  );
  const members = declared.flatMap((id) => {
    const m = classMember(id.parent);
    return m !== undefined && isMethodDeclaration(m) ? [m] : [];
  });
  return members.length === declared.length ? members : [];
}

function typedByCallee(f: Node, index: number, sourceFile: SourceFile): boolean {
  const up = skipParenUp(f);
  const call = up.parent;
  if (!isCallExpression(call)) return false;
  const at = call.arguments.indexOf(up as Expression);
  const callees = at < 0 ? [] : calleesOf(call, sourceFile);
  return (
    callees.length > 0 &&
    callees.every((callee) => {
      const type = callee.parameters[at]?.type;
      if (type === undefined || !isFunctionTypeNode(type)) return false;
      const written = type.parameters[index]?.type?.getText(sourceFile);
      const generic = [...typeParametersAround(callee), ...(type.typeParameters ?? [])];
      return written !== undefined && !generic.some((t) => t.name.text === written);
    })
  );
}

function classMember(f: Node): Member | undefined {
  return (isMethodDeclaration(f) || isSetAccessorDeclaration(f)) &&
    isClassLikeDeclaration(f.parent) &&
    isIdentifier(f.name)
    ? f
    : undefined;
}

const COUNTERS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusPlusToken,
  SyntaxKind.MinusMinusToken,
]);

function writtenAround(user: Node, up: Node): 'plain' | 'other' | undefined {
  if (isBinaryExpression(user) && user.left === up) {
    const k = user.operatorToken.kind;
    if (k === SyntaxKind.EqualsToken) return 'plain';
    return k >= SyntaxKind.FirstAssignment && k <= SyntaxKind.LastAssignment ? 'other' : undefined;
  }
  if (
    (isPrefixUnaryExpression(user) || isPostfixUnaryExpression(user)) &&
    COUNTERS.has(user.operator)
  ) {
    return 'other';
  }
  const pattern =
    isArrayLiteralExpression(user) ||
    isPropertyAssignment(user) ||
    isShorthandPropertyAssignment(user) ||
    isSpreadElement(user) ||
    isForOfStatement(user) ||
    isForInStatement(user);
  return pattern ? 'other' : undefined;
}

function memberSitesOf(m: Member, sourceFile: SourceFile): CallSites {
  const lists: (readonly Expression[])[] = [];
  for (const id of identifiersNamed(sourceFile, (m.name as Identifier).text)) {
    const parent = id.parent;
    if (isBindingElement(parent) || isShorthandPropertyAssignment(parent)) return 'escapes';
    if (!isPropertyAccessExpression(parent) || parent.name !== id) continue;
    const up = skipParenUp(parent);
    const user = up.parent;
    if (isMethodDeclaration(m)) {
      if (isCallExpression(user) && user.expression === up && user.questionDotToken === undefined) {
        lists.push(user.arguments);
        continue;
      }
      return 'escapes';
    }
    const written = writtenAround(user, up);
    if (written === 'other') return 'escapes';
    if (written === 'plain') lists.push([(user as BinaryExpression).right]);
  }
  return { lists, callback: false };
}
