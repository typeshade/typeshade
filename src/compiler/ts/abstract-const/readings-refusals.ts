import ts from 'typescript';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import type { SourceChange } from '../remedies/contracts.js';
import { readingsFrom } from '../abstract-const.js';
import { authoredText } from './authored-text.js';
import { declarationOf } from './declaration-of.js';
import { readingsSentenceOf } from './readings-sentence.js';
import { identifiersNamed } from './syntax-lookup.js';
import { readingsAtType } from './written-readings.js';
import { skipParenNodes } from './written-syntax.js';

export interface TwoReadings {
  readonly u32: number;
  readonly ts: number;
  readonly unproven?: boolean;
  readonly noEdit?: boolean;
}

function readsVariable(node: ts.Node, d: ts.VariableDeclaration): boolean {
  if (ts.isIdentifier(node)) return declarationOf(node.text, node) === d;
  return ts.forEachChild(node, (c) => readsVariable(c, d) || undefined) === true;
}

function storedDiffering(
  d: ts.VariableDeclaration | ts.PropertyDeclaration,
  type: string,
): ts.Expression | undefined {
  if (type !== 'u32' && type !== 'i32') return undefined;
  const stored: ts.Expression[] = d.initializer === undefined ? [] : [d.initializer];
  if (ts.isVariableDeclaration(d) && ts.isIdentifier(d.name)) {
    for (const id of identifiersNamed(d.getSourceFile(), d.name.text)) {
      const p = id.parent;
      if (
        ts.isBinaryExpression(p) &&
        p.left === id &&
        p.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        declarationOf(id.text, id) === d &&
        !readsVariable(p.right, d)
      ) {
        stored.push(p.right);
      }
    }
  }
  return stored.find((e) => readingsAtType(readingsFrom(e), type) !== undefined);
}

export function declarationChange(
  name: string,
  at: ts.Node,
  type: string,
  annotate = false,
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
  const stored = storedDiffering(d, type);
  if (stored !== undefined && !annotate) return conversionAt(stored, type);
  if (stored !== undefined && stored === d.initializer) {
    const text = `: ${type} = ${conversionAt(stored, type).text}`;
    return { start: d.name.getEnd(), end: stored.getEnd(), text };
  }
  return { start: d.name.getEnd(), end: d.type?.getEnd() ?? d.name.getEnd(), text: `: ${type}` };
}

export interface ReadingsRefusal {
  readonly node: ts.Expression;
  readonly operation: ts.Node;
  readonly operator: string;
  readonly readings: TwoReadings;
  readonly peer?: 'i32' | 'u32';
  readonly target: boolean;
  readonly written?: string;
  diagnostic: TsCompilerDiagnostic;
}

export const saysNoEdit = (r: ReadingsRefusal): boolean =>
  r.written !== undefined || r.readings.noEdit === true;

export const readingsRefusalsOf = new WeakMap<ts.SourceFile, ReadingsRefusal[]>();

export const followOnsOf = new WeakMap<
  ts.SourceFile,
  { readonly node: ts.Expression; readonly diagnostic: TsCompilerDiagnostic }[]
>();

export const compoundTarget = (r: {
  readonly target: boolean;
  readonly operator: string;
}): boolean => r.target && r.operator.endsWith('=');

function declaredWith(
  name: string,
  at: ts.Node,
  type: string,
  annotate = false,
): string | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !ts.isVariableDeclaration(d) || d.initializer === undefined)
    return undefined;
  const list = d.parent;
  const keyword =
    ts.isVariableDeclarationList(list) && list.flags & ts.NodeFlags.Const ? 'const' : 'let';
  const stored = storedDiffering(d, type);
  if (stored === undefined) return `${keyword} ${name}: ${type} = ${authoredText(d.initializer)}`;
  const converted = `${type}(${authoredText(skipParenNodes(stored))})`;
  if (stored !== d.initializer) return `${name} = ${converted}`;
  return `${keyword} ${name}${annotate ? `: ${type}` : ''} = ${converted}`;
}

export function readingsRemedy(r: ReadingsRefusal, type: 'u32' | 'i32' | null): string {
  const text = authoredText(skipParenNodes(r.node));
  if (r.target) {
    if (type === null) return `Declare "${text}" with u32 or i32 to choose its value.`;
    const line = declaredWith(text, r.node, type, compoundTarget(r));
    return line === undefined
      ? `Declare "${text}" with ${type} to choose its value.`
      : `Write "${line}" for the ${type} value.`;
  }
  if (r.readings.noEdit === true) return '';
  return type === null
    ? `Write u32(…) or i32(…) around "${text}" to choose its value.`
    : `Write "${isShorthand(r.node) ? `${text}: ` : ''}${type}(${text})" for the ${type} value.`;
}

const isShorthand = (node: ts.Expression): boolean =>
  ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node;

export function conversionAt(node: ts.Expression, type: string): SourceChange {
  const text = authoredText(skipParenNodes(node));
  return {
    start: node.getStart(),
    end: node.getEnd(),
    text: `${isShorthand(node) ? `${text}: ` : ''}${type}(${text})`,
  };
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
    readingsSentenceOf(r, readingsRemedy(r, r.peer ?? 'u32')).trimEnd(),
    TS_CODES.TYPE_MISMATCH,
  );
  diagnostics.push(r.diagnostic);
  let list = readingsRefusalsOf.get(sourceFile);
  if (list === undefined) readingsRefusalsOf.set(sourceFile, (list = []));
  list.push(r);
}

export function declarationWithType(name: string, at: ts.Node, type: string): string | undefined {
  return declaredWith(name, at, type, true);
}
