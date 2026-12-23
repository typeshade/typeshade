import { NodeFlags } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import { isVariableDeclaration, isVariableDeclarationList } from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { readingsFrom } from '../abstract-const.js';
import { authoredText } from './authored-text.js';
import { declarationOf } from './declaration-of.js';
import { readingsSentenceOf } from './readings-sentence.js';
import { skipParenNodes } from './written-syntax.js';
import * as products from './exact-product.js';
import { givesBack } from './same-tree.js';
import { readsGeneric } from './reads-generic.js';
import { isShorthand, storedDiffering } from './declaration-change.js';
import type { TwoReadings } from './two-readings.js';
export type { TwoReadings } from './two-readings.js';

export interface ReadingsRefusal {
  readonly node: Expression;
  readonly operation: Node;
  readonly operator: string;
  readonly readings: TwoReadings;
  readonly peer?: 'i32' | 'u32';
  readonly target: boolean;
  readonly written?: string;
  diagnostic: TsCompilerDiagnostic;
}

export const saysNoEdit = (r: ReadingsRefusal): boolean =>
  r.written !== undefined || r.readings.noEdit === true;

export const readingsRefusalsOf = new WeakMap<SourceFile, ReadingsRefusal[]>();

export const followOnsOf =
  fileRunTable<{ readonly node: Expression; readonly diagnostic: TsCompilerDiagnostic }[]>();

export const compoundTarget = (r: {
  readonly target: boolean;
  readonly operator: string;
}): boolean => r.target && r.operator.endsWith('=');

function declaredWith(name: string, at: Node, type: string, annotate = false): string | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !isVariableDeclaration(d) || d.initializer === undefined) return undefined;
  const list = d.parent;
  const keyword = isVariableDeclarationList(list) && list.flags & NodeFlags.Const ? 'const' : 'let';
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
  if (r.readings.noEdit === true || (type !== null && givesBack(r.node, type, r.readings.unproven)))
    return '';
  return type === null
    ? `Write u32(…) or i32(…) around "${text}" to choose its value.`
    : `Write "${isShorthand(r.node) ? `${text}: ` : ''}${type}(${text})" for the ${type} value.`;
}

export function refuseTwoReadings(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  info: Omit<ReadingsRefusal, 'diagnostic'>,
): void {
  const onlyItself =
    info.readings.unproven === true &&
    (givesBack(info.node, 'i32', true) || givesBack(info.node, 'u32', true));
  const verified =
    onlyItself || readsGeneric(info.node)
      ? { ...info, readings: { ...info.readings, noEdit: true } }
      : info;
  const r = products.withoutUnverifiedEdit(verified, readingsFrom(info.node)) as ReadingsRefusal;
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

export function declarationWithType(name: string, at: Node, type: string): string | undefined {
  return declaredWith(name, at, type, true);
}
