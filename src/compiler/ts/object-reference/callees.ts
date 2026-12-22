// Implements: Rule 8.8, Rule 8.18, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { Reader } from '../source-types.js';
import { fileFunction, functionAt } from './functions.js';
import { constructorsOf, mayRun } from './members.js';
import { bare } from './places.js';

export type Callee =
  ts.FunctionDeclaration | ts.MethodDeclaration | ts.ConstructorDeclaration | WrittenHere;
export type Call = ts.CallExpression | ts.NewExpression;
type WrittenHere = ts.ArrowFunction | ts.FunctionExpression;

const HANDED = new WeakMap<ts.ParameterDeclaration, readonly Callee[]>();
const CALLS = new WeakMap<ts.SourceFile, readonly Call[]>();

export function calleesOf(call: Call): readonly Callee[] {
  const callee = bare(call.expression);
  if (ts.isNewExpression(call) || callee.kind === ts.SyntaxKind.SuperKeyword)
    return constructorsOf(callee);
  if (!ts.isPropertyAccessExpression(callee)) return functionsGivenBy(callee);
  const file = fileFunction(call);
  if (file !== undefined) return [file];
  const reader = new Reader(call.getSourceFile());
  return mayRun(callee.expression, callee.name.text, 'method', reader).filter(
    (m): m is ts.MethodDeclaration => ts.isMethodDeclaration(m) && m.body !== undefined,
  );
}

export function functionsGivenBy(value: ts.Expression): readonly Callee[] {
  const e = bare(value);
  if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return [e];
  if (!ts.isIdentifier(e)) return [];
  const nested = nestedFunction(e);
  if (nested !== undefined) return [nested];
  const declared = new Reader(e.getSourceFile()).declOf(e.text, e);
  if (declared === undefined) {
    const file = functionAt(e);
    return file === undefined ? [] : [file];
  }
  if (ts.isParameter(declared)) return handedTo(declared);
  if (!ts.isVariableDeclaration(declared) || declared.initializer === undefined) return [];
  const init = bare(declared.initializer);
  return ts.isArrowFunction(init) || ts.isFunctionExpression(init) ? [init] : [];
}

function nestedFunction(name: ts.Identifier): ts.FunctionDeclaration | undefined {
  const reader = new Reader(name.getSourceFile());
  const variable = reader.declOf(name.text, name);
  for (let at: ts.Node = name.parent; !ts.isSourceFile(at); at = at.parent) {
    if (ts.isBlock(at) || ts.isCaseClause(at) || ts.isDefaultClause(at)) {
      const found = at.statements.find(
        (st): st is ts.FunctionDeclaration =>
          ts.isFunctionDeclaration(st) && st.name?.text === name.text && st.body !== undefined,
      );
      if (found !== undefined) return found;
    }
    if (variable !== undefined && ts.findAncestor(variable, (n) => n === at) !== undefined)
      return undefined;
  }
  return undefined;
}

function handedTo(parameter: ts.ParameterDeclaration): readonly Callee[] {
  const known = HANDED.get(parameter);
  if (known !== undefined) return known;
  HANDED.set(parameter, []);
  const taker = parameter.parent;
  const at = (taker.parameters as readonly ts.ParameterDeclaration[]).indexOf(parameter);
  const handed = new Set<Callee>();
  for (const call of callsIn(parameter.getSourceFile())) {
    const value = call.arguments?.[at];
    if (value === undefined || !calleesOf(call).some((c) => c === taker)) continue;
    for (const f of functionsGivenBy(value)) handed.add(f);
  }
  const found = [...handed];
  HANDED.set(parameter, found);
  return found;
}

function callsIn(sourceFile: ts.SourceFile): readonly Call[] {
  const known = CALLS.get(sourceFile);
  if (known !== undefined) return known;
  const calls: Call[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) calls.push(n);
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  CALLS.set(sourceFile, calls);
  return calls;
}
