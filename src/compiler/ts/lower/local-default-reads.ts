import type { Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import { isIdentifier, isTypeNode } from 'typescript/ast/is';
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

function identifierAt(root: Node, sourceFile: SourceFile, start: number): Identifier | undefined {
  let found: Identifier | undefined;
  const visit = (node: Node): void => {
    if (isIdentifier(node) && node.getStart(sourceFile) === start) found = node;
    else node.forEachChild(visit);
  };
  visit(root);
  return found;
}

function readsALocalOfAFunction(
  error: TsCompilerDiagnostic,
  node: Expression,
  sourceFile: SourceFile,
): boolean {
  const id = identifierAt(node, sourceFile, error.start);
  const declaration = id === undefined ? undefined : declarationOf(id);
  return declaration !== undefined && functionAround(declaration) !== undefined;
}

function readsAnEnclosingFunction(node: Expression): boolean {
  const own = functionAround(node);
  const inside = (n: Node): boolean => n.pos >= node.pos && n.end <= node.end;
  const reads = (at: Node): boolean => {
    if (isTypeNode(at)) return false;
    if (isIdentifier(at) && isValueRead(at)) {
      const declaration = declarationOf(at);
      if (declaration === undefined || inside(declaration)) return false;
      const around = functionAround(declaration);
      return around !== undefined && around !== own;
    }
    return at.forEachChild(reads) ?? false;
  };
  return reads(node);
}

export function lowerLocalDefault(
  stub: FuncDecl,
  i: number,
  final: boolean,
  node: Expression,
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
  sourceFile: SourceFile,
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
