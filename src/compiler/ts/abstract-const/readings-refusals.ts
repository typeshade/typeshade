import ts from 'typescript';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import type { SourceChange } from '../remedies/contracts.js';
import { declarationOf } from './declaration-of.js';
import { readingsSentenceOf } from './readings-sentence.js';
import { identifiersNamed } from './syntax-lookup.js';
import { skipParenNodes } from './written-syntax.js';

export interface TwoReadings {
  readonly u32: number;
  readonly ts: number;
  readonly unproven?: boolean;
  readonly noEdit?: boolean;
}

export function declarationChange(
  name: string,
  at: ts.Node,
  type: string,
): SourceChange | undefined {
  let d: ts.VariableDeclaration | ts.PropertyDeclaration | undefined;
  const local = declarationOf(name, at);
  if (local !== undefined && ts.isVariableDeclaration(local)) d = local;
  else if (local === undefined) {
    const fields = identifiersNamed(at.getSourceFile(), name)
      .map((id) => id.parent)
      .filter(
        (p): p is ts.PropertyDeclaration =>
          ts.isPropertyDeclaration(p) &&
          p.name.kind === ts.SyntaxKind.Identifier &&
          (p.name as ts.Identifier).text === name,
      );
    if (fields.length === 1) d = fields[0];
  }
  if (d === undefined) return undefined;
  return { start: d.name.getEnd(), end: d.type?.getEnd() ?? d.name.getEnd(), text: `: ${type}` };
}

export interface ReadingsRefusal {
  readonly node: ts.Expression;
  readonly operation: ts.Node;
  readonly operator: string;
  readonly readings: TwoReadings;
  readonly peer?: 'i32' | 'u32';
  readonly target: boolean;
  diagnostic: TsCompilerDiagnostic;
}

export const readingsRefusalsOf = new WeakMap<ts.SourceFile, ReadingsRefusal[]>();

function declaredWith(name: string, at: ts.Node, type: string): string | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !ts.isVariableDeclaration(d) || d.initializer === undefined)
    return undefined;
  const list = d.parent;
  const keyword =
    ts.isVariableDeclarationList(list) && list.flags & ts.NodeFlags.Const ? 'const' : 'let';
  return `${keyword} ${name}: ${type} = ${d.initializer.getText().replace(/\s+/g, ' ')}`;
}

export function readingsRemedy(r: ReadingsRefusal, type: 'u32' | 'i32' | null): string {
  const text = skipParenNodes(r.node).getText().replace(/\s+/g, ' ');
  if (r.target) {
    if (type === null) return `Declare "${text}" with u32 or i32 to choose its value.`;
    const line = declaredWith(text, r.node, type);
    return line === undefined
      ? `Declare "${text}" with ${type} to choose its value.`
      : `Write "${line}" for the ${type} value.`;
  }
  return type === null
    ? `Write u32(…) or i32(…) around "${text}" to choose its value.`
    : `Write "${type}(${text})" for the ${type} value.`;
}

export function refuseTwoReadings(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  info: Omit<ReadingsRefusal, 'diagnostic'>,
): void {
  const r = info as ReadingsRefusal;
  r.diagnostic = makeDiagnostic(
    sourceFile,
    info.node,
    readingsSentenceOf(r, readingsRemedy(r, 'u32')),
    TS_CODES.TYPE_MISMATCH,
  );
  diagnostics.push(r.diagnostic);
  let list = readingsRefusalsOf.get(sourceFile);
  if (list === undefined) readingsRefusalsOf.set(sourceFile, (list = []));
  list.push(r);
}

export function declarationWithType(name: string, at: ts.Node, type: string): string | undefined {
  return declaredWith(name, at, type);
}
