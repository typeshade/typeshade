import type ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import {
  deferUnsupportedDefault,
  isLocalDefaults,
  unsupportedDefaultOf,
} from './param-defaults.js';

const READS_A_NAME = new Set<string>([TS_CODES.UNKNOWN_NAME, TS_CODES.UNKNOWN_FN]);

export function lowerLocalDefault(
  stub: FuncDecl,
  i: number,
  final: boolean,
  diagnostics: TsCompilerDiagnostic[],
  lower: (into: TsCompilerDiagnostic[]) => Expr | undefined,
): Expr | undefined {
  if (!isLocalDefaults(stub)) return lower(diagnostics);
  const said: TsCompilerDiagnostic[] = [];
  const lowered = lower(said);
  const errors = said.filter((d) => d.category === 'error');
  if (
    !lowered &&
    final &&
    errors.length > 0 &&
    errors.every((d) => READS_A_NAME.has(d.code ?? ''))
  ) {
    deferUnsupportedDefault(stub, i);
    return undefined;
  }
  diagnostics.push(...said);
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
    `The default for "${name}" of "${shown}" is "${node.getText(sourceFile)}", and a default of a ` +
    "local function is read in the module's scope, where it cannot read a local of the enclosing " +
    `function: not supported yet. Pass the argument at each call that omits "${name}".`;
  const made = makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED);
  if (!diagnostics.some((d) => d.start === made.start && d.message === made.message)) {
    diagnostics.push(made);
  }
  return true;
}
