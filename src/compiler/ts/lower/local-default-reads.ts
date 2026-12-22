import ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { declarationOf, functionAround, isValueRead } from './closures.js';
import {
  deferUnsupportedDefault,
  isLocalDefaults,
  unsupportedDefaultOf,
} from './param-defaults.js';

const LITERAL_CLASS = /^ObjectLiteral_\d+\./;

const READS_A_NAME = new Set<string>([TS_CODES.UNKNOWN_NAME, TS_CODES.UNKNOWN_FN]);

function identifierAt(
  root: ts.Node,
  sourceFile: ts.SourceFile,
  start: number,
): ts.Identifier | undefined {
  let found: ts.Identifier | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.getStart(sourceFile) === start) found = node;
    else ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

function readsALocalOfAFunction(
  error: TsCompilerDiagnostic,
  node: ts.Expression,
  sourceFile: ts.SourceFile,
): boolean {
  const id = identifierAt(node, sourceFile, error.start);
  const declaration = id === undefined ? undefined : declarationOf(id);
  return declaration !== undefined && functionAround(declaration) !== undefined;
}

function readsAnEnclosingFunction(node: ts.Expression): boolean {
  const own = functionAround(node);
  const inside = (n: ts.Node): boolean => n.pos >= node.pos && n.end <= node.end;
  const reads = (at: ts.Node): boolean => {
    if (ts.isTypeNode(at)) return false;
    if (ts.isIdentifier(at) && isValueRead(at)) {
      const declaration = declarationOf(at);
      if (declaration === undefined || inside(declaration)) return false;
      const around = functionAround(declaration);
      return around !== undefined && around !== own;
    }
    return ts.forEachChild(at, reads) ?? false;
  };
  return reads(node);
}

export function lowerLocalDefault(
  stub: FuncDecl,
  i: number,
  final: boolean,
  node: ts.Expression,
  diagnostics: TsCompilerDiagnostic[],
  lower: (into: TsCompilerDiagnostic[]) => Expr | undefined,
): Expr | undefined {
  const enclosing = readsAnEnclosingFunction(node);
  if (!isLocalDefaults(stub) && !enclosing) return lower(diagnostics);
  const said: TsCompilerDiagnostic[] = [];
  const lowered = lower(said);
  const errors = said.filter((d) => d.category === 'error');
  const readsALocal = (d: TsCompilerDiagnostic): boolean =>
    READS_A_NAME.has(d.code ?? '') && readsALocalOfAFunction(d, node, node.getSourceFile());
  if (enclosing && errors.every(readsALocal)) {
    if (final) deferUnsupportedDefault(stub, i);
    return undefined;
  }
  diagnostics.push(
    ...(lowered || !final ? said : said.filter((d) => !errors.includes(d) || !readsALocal(d))),
  );
  return lowered;
}

export function refuseUnsupportedDefault(
  stub: FuncDecl,
  i: number,
  shown: string,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const node = unsupportedDefaultOf(stub, i);
  if (node === undefined) return false;
  const name = stub.params[i]!.name;
  const message =
    `The default for "${name}" of "${shown.replace(LITERAL_CLASS, '')}" is "${node.getText(sourceFile)}", and a default of a ` +
    "local function is read in the module's scope, where it cannot read a local of the enclosing " +
    `function: not supported yet. Pass the argument at each call that omits "${name}".`;
  const made = makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED);
  if (!diagnostics.some((d) => d.start === made.start && d.message === made.message)) {
    diagnostics.push(made);
  }
  return true;
}
