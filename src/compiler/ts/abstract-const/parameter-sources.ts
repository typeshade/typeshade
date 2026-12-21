import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import { identifiersNamed, skipParenUp } from './syntax-lookup.js';
import { writtenTypeText } from './written-syntax.js';

export type ParameterSources = 'declared' | 'callback' | 'escapes' | ts.Expression[];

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

type CallSites =
  'escapes' | { readonly calls: readonly ts.CallExpression[]; readonly callback: boolean };

interface FileSources {
  readonly parameters: Map<ts.ParameterDeclaration, ParameterSources>;
  readonly sites: Map<Callable, CallSites>;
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
  const own = (p.parent as ts.SignatureDeclaration).typeParameters ?? [];
  return own.some((t) => t.name.text === written);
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
    return 'callback';
  }
  const name = boundName(f);
  if (name === undefined) return 'escapes';
  const callable = f as Callable;
  const memo = fileSources(sourceFile).sites;
  let sites = memo.get(callable);
  if (sites === undefined) memo.set(callable, (sites = callSitesOf(callable, name, sourceFile)));
  if (sites === 'escapes') return 'escapes';
  const index = callable.parameters.indexOf(p);
  const sources: ts.Expression[] = [];
  for (const call of sites.calls) {
    if (call.arguments.slice(0, index + 1).some(ts.isSpreadElement)) return 'escapes';
    if (index < call.arguments.length) sources.push(call.arguments[index]!);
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
  const calls: ts.CallExpression[] = [];
  let callback = false;
  for (const id of identifiersNamed(sourceFile, name.text)) {
    if (id === name) continue;
    const parent = id.parent;
    if (ts.isExportSpecifier(parent) || ts.isExportAssignment(parent)) continue;
    if (namesAnother(id)) continue;
    if (calleeAt(name.text, id, Infinity) !== callable) continue;
    const up = skipParenUp(id);
    const call = up.parent;
    if (
      ts.isCallExpression(call) &&
      call.expression === up &&
      call.questionDotToken === undefined
    ) {
      calls.push(call);
      continue;
    }
    if (isArrayCallback(id)) {
      callback = true;
      continue;
    }
    return 'escapes';
  }
  return { calls, callback };
}
