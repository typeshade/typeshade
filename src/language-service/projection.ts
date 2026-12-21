// Implements: Rule 12.7

import { analyzedTreeOf } from '../compiler/ts/source-file/analyzed-tree.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  GetAccessorDeclaration,
  Identifier,
  MethodDeclaration,
  Node,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassLikeDeclaration,
  isDecorator,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import type { ShaderType } from '../core/ir/types.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import type { ImportHooks } from '../compiler/ts/link.js';
import { inferredReturnAt } from '../compiler/ts/symbols.js';
import { authorTypeText } from '../compiler/ts/context.js';
import { stageDeclarationOfFunction } from '../compiler/ts/stage-call.js';
import { clampPosition } from './positions.js';
import type { TypeshadePosition } from './types.js';
import { optionalInner } from '../compiler/ts/optional.js';
import { ambientSpelling, sizedArraySpelling } from './projection/spelling.js';
import {
  fieldCandidates,
  listCandidates,
  logicalBitwiseOperations,
  reduceCandidates,
} from './projection/candidates.js';

export interface Insertion {
  readonly at: number;
  readonly text: string;
}

export type ErasedResult = 'shape' | 'bool';

export const ERASING_OPERATORS: ReadonlyMap<SyntaxKind, ErasedResult> = new Map([
  [SyntaxKind.PlusToken, 'shape'],
  [SyntaxKind.MinusToken, 'shape'],
  [SyntaxKind.AsteriskToken, 'shape'],
  [SyntaxKind.SlashToken, 'shape'],
  [SyntaxKind.PercentToken, 'shape'],
  [SyntaxKind.AsteriskAsteriskToken, 'shape'],
  [SyntaxKind.AmpersandToken, 'shape'],
  [SyntaxKind.BarToken, 'shape'],
  [SyntaxKind.CaretToken, 'shape'],
  [SyntaxKind.LessThanLessThanToken, 'shape'],
  [SyntaxKind.GreaterThanGreaterThanToken, 'shape'],
  [SyntaxKind.PlusEqualsToken, 'shape'],
  [SyntaxKind.MinusEqualsToken, 'shape'],
  [SyntaxKind.AsteriskEqualsToken, 'shape'],
  [SyntaxKind.SlashEqualsToken, 'shape'],
  [SyntaxKind.PercentEqualsToken, 'shape'],
  [SyntaxKind.AsteriskAsteriskEqualsToken, 'shape'],
  [SyntaxKind.AmpersandEqualsToken, 'shape'],
  [SyntaxKind.BarEqualsToken, 'shape'],
  [SyntaxKind.CaretEqualsToken, 'shape'],
  [SyntaxKind.LessThanLessThanEqualsToken, 'shape'],
  [SyntaxKind.GreaterThanGreaterThanEqualsToken, 'shape'],
  [SyntaxKind.LessThanToken, 'bool'],
  [SyntaxKind.LessThanEqualsToken, 'bool'],
  [SyntaxKind.GreaterThanToken, 'bool'],
  [SyntaxKind.GreaterThanEqualsToken, 'bool'],
  [SyntaxKind.EqualsEqualsEqualsToken, 'bool'],
  [SyntaxKind.ExclamationEqualsEqualsToken, 'bool'],
]);

export const ERASING_UNARY_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.MinusToken,
  SyntaxKind.PlusToken,
  SyntaxKind.TildeToken,
  SyntaxKind.ExclamationToken,
  SyntaxKind.PlusPlusToken,
  SyntaxKind.MinusMinusToken,
]);

function hasOperator(node: Node): boolean {
  if (isBinaryExpression(node) && ERASING_OPERATORS.has(node.operatorToken.kind)) return true;
  if (
    (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
    ERASING_UNARY_OPERATORS.has(node.operator)
  ) {
    return true;
  }
  return node.forEachChild((child) => (hasOperator(child) ? true : undefined)) === true;
}

function memberSpelling(type: ShaderType): string | undefined {
  if (type.kind === 'scalar') return type.scalar === 'bool' ? undefined : type.scalar;
  if (type.kind === 'f64') return 'f64';
  const inner = optionalInner(type);
  if (inner !== undefined) {
    const spelled = memberSpelling(inner);
    return spelled === undefined ? undefined : `${spelled} | undefined`;
  }
  return ambientSpelling(type);
}

export function planInsertions(text: string, fileName: string, imports?: ImportHooks): Insertion[] {
  const syntax = parseSourceFile(fileName, text);
  if (
    candidates(syntax).length === 0 &&
    functionCandidates(syntax).length === 0 &&
    fieldCandidates(syntax).length === 0 &&
    reduceCandidates(syntax).length === 0 &&
    logicalBitwiseOperations(syntax).length === 0 &&
    listCandidates(syntax).length === 0
  ) {
    return [];
  }
  let analysis: ReturnType<typeof compileTsSource>;
  try {
    analysis = compileTsSource(text, {
      fileName,
      requireDirective: true,
      emit: false,
      ...imports,
    });
  } catch {
    return [];
  }
  if (!analysis.hasDirective) return [];
  const byNameStart = new Map<number, ShaderType>();
  for (const symbol of analysis.symbols) {
    if (symbol.kind === 'local' || symbol.kind === 'const')
      byNameStart.set(symbol.start, symbol.type);
  }
  const fieldTypes = new Map<number, ShaderType>();
  for (const symbol of analysis.symbols) {
    if (symbol.kind === 'field' || symbol.kind === 'const' || symbol.kind === 'binding')
      fieldTypes.set(symbol.start, symbol.type);
  }
  const out: Insertion[] = [];
  for (const name of fieldCandidates(analyzedTreeOf(analysis))) {
    const type = fieldTypes.get(name.getStart(analyzedTreeOf(analysis)));
    const spelled =
      type === undefined || (type.kind !== 'scalar' && type.kind !== 'f64')
        ? sizedArraySpelling(type, name.parent)
        : memberSpelling(type);
    if (spelled !== undefined) out.push({ at: name.getEnd(), text: `: ${spelled}` });
  }
  for (const name of candidates(analyzedTreeOf(analysis))) {
    const type = byNameStart.get(name.getStart(analyzedTreeOf(analysis)));
    const spelled = type === undefined ? undefined : ambientSpelling(type);
    if (spelled !== undefined) out.push({ at: name.getEnd(), text: `: ${spelled}` });
  }
  for (const name of listCandidates(analyzedTreeOf(analysis))) {
    const at = name.getStart(analyzedTreeOf(analysis));
    const spelled = sizedArraySpelling(byNameStart.get(at) ?? fieldTypes.get(at), undefined);
    if (spelled !== undefined) out.push({ at: name.getEnd(), text: `: ${spelled}` });
  }
  const sf = analyzedTreeOf(analysis);
  for (const fn of functionCandidates(sf)) {
    const lowered = stageDeclarationOfFunction(fn) ?? fn;
    const type = inferredReturnAt(sf, lowered.getStart(sf));
    const spelled =
      type === undefined
        ? undefined
        : (memberSpelling(type) ??
          (type.kind === 'struct' && isEntryFunction(fn) ? authorTypeText(type) : undefined));
    if (spelled === undefined) continue;
    const close = fn.getChildren(sf).find((c) => c.kind === SyntaxKind.CloseParenToken);
    if (close !== undefined) {
      out.push({ at: close.getEnd(), text: `: ${spelled}` });
      continue;
    }
    const only = fn.parameters[0];
    if (only === undefined) continue;
    out.push({ at: only.getStart(sf), text: '(' });
    out.push({ at: only.getEnd(), text: ')' });
    out.push({ at: only.getEnd(), text: `: ${spelled}` });
  }
  const lowered = new Map(analysis.expressions.map((e) => [`${e.start}:${e.length}`, e.type]));
  const typeOf = (node: Node): ShaderType | undefined =>
    lowered.get(`${node.getStart(sf)}:${node.getWidth(sf)}`) ?? undefined;
  for (const call of reduceCandidates(sf)) {
    const type = typeOf(call);
    const spelled = type === undefined ? undefined : memberSpelling(type);
    if (spelled === undefined) continue;
    const receiver = typeOf((call.expression as PropertyAccessExpression).expression);
    const size = receiver?.kind === 'array' ? receiver.size : undefined;
    const args = size === undefined ? spelled : `${spelled}, ${String(size)}`;
    out.push({ at: call.expression.getEnd(), text: `<${args}>` });
  }
  for (const op of logicalBitwiseOperations(sf)) {
    const type = typeOf(op);
    if (type?.kind !== 'scalar' || type.scalar !== 'bool') continue;
    out.push({ at: op.getStart(sf), text: '((' });
    out.push({ at: op.getEnd(), text: ') as unknown as bool)' });
  }
  return out.sort((a, b) => a.at - b.at);
}

type FunctionCandidate =
  | FunctionDeclaration
  | MethodDeclaration
  | GetAccessorDeclaration
  | ArrowFunction
  | FunctionExpression;

function returnedValues(fn: FunctionCandidate): Expression[] {
  const body = fn.body;
  if (body === undefined) return [];
  if (!isBlock(body)) return [body];
  const out: Expression[] = [];
  const visit = (node: Node): void => {
    if (isReturnStatement(node)) {
      if (node.expression !== undefined) out.push(node.expression);
      return;
    }
    if (isFunctionLike(node) || isClassLikeDeclaration(node)) return;
    node.forEachChild(visit);
  };
  body.forEachChild(visit);
  return out;
}

function isEntryFunction(fn: FunctionCandidate): boolean {
  const parent = fn.parent;
  if (
    (isFunctionExpression(fn) || isArrowFunction(fn)) &&
    isCallExpression(parent) &&
    isIdentifier(parent.expression) &&
    ['vertex', 'fragment'].includes(parent.expression.text)
  )
    return true;
  return (
    isFunctionDeclaration(fn) &&
    (fn.modifiers ?? []).some(
      (m) => isDecorator(m) && /^@(vertex|fragment)\b/.test(m.getText(fn.getSourceFile())),
    )
  );
}

function functionCandidates(sourceFile: SourceFile): FunctionCandidate[] {
  const out: FunctionCandidate[] = [];
  const visit = (node: Node): void => {
    if (
      (isFunctionDeclaration(node) ||
        isMethodDeclaration(node) ||
        isGetAccessorDeclaration(node) ||
        isArrowFunction(node) ||
        isFunctionExpression(node)) &&
      node.type === undefined &&
      (returnedValues(node).some(hasOperator) ||
        (isEntryFunction(node) && returnedValues(node).length > 0))
    ) {
      out.push(node);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

function candidates(sourceFile: SourceFile): Identifier[] {
  const out: Identifier[] = [];
  const visit = (node: Node): void => {
    if (
      isVariableDeclaration(node) &&
      isIdentifier(node.name) &&
      node.type === undefined &&
      node.initializer !== undefined &&
      !isForStatement(node.parent.parent) &&
      hasOperator(node.initializer)
    ) {
      out.push(node.name);
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export class Projection {
  readonly projected: string;
  private readonly originalFile: SourceFile;
  private readonly projectedFile: SourceFile;

  constructor(
    readonly original: string,
    readonly insertions: readonly Insertion[],
  ) {
    let out = '';
    let from = 0;
    for (const insertion of insertions) {
      out += original.slice(from, insertion.at) + insertion.text;
      from = insertion.at;
    }
    this.projected = out + original.slice(from);
    this.originalFile = parseSourceFile('original.ts', original);
    this.projectedFile = parseSourceFile('projected.ts', this.projected);
  }

  insertionStarts(): number[] {
    let shift = 0;
    return this.insertions.map((insertion) => {
      const at = insertion.at + shift;
      shift += insertion.text.length;
      return at;
    });
  }

  insertionLengths(): number[] {
    return this.insertions.map((insertion) => insertion.text.length);
  }

  get isIdentity(): boolean {
    return this.insertions.length === 0;
  }

  toProjected(offset: number): number {
    let shift = 0;
    for (const insertion of this.insertions) {
      if (insertion.at > offset) break;
      if (insertion.at < offset || insertion.text.startsWith('(')) {
        shift += insertion.text.length;
      }
    }
    return offset + shift;
  }

  toOriginal(offset: number): number {
    let shift = 0;
    for (const insertion of this.insertions) {
      const start = insertion.at + shift;
      if (offset <= start) break;
      if (offset < start + insertion.text.length) return insertion.at;
      shift += insertion.text.length;
    }
    return offset - shift;
  }

  toProjectedPosition(position: TypeshadePosition): TypeshadePosition {
    const p = clampPosition(this.originalFile.text, position.line, position.character);
    const offset = this.originalFile.getPositionOfLineAndCharacter(p.line, p.character);
    return this.projectedFile.getLineAndCharacterOfPosition(this.toProjected(offset));
  }

  originalPositionAt(offset: number): TypeshadePosition {
    const clamped = Math.max(0, Math.min(offset, this.original.length));
    return this.originalFile.getLineAndCharacterOfPosition(clamped);
  }

  originalOffsetAt(position: TypeshadePosition): number {
    const p = clampPosition(this.originalFile.text, position.line, position.character);
    return this.originalFile.getPositionOfLineAndCharacter(p.line, p.character);
  }

  isInserted(position: TypeshadePosition): boolean {
    const p = clampPosition(this.projectedFile.text, position.line, position.character);
    const offset = this.projectedFile.getPositionOfLineAndCharacter(p.line, p.character);
    let shift = 0;
    for (const insertion of this.insertions) {
      const start = insertion.at + shift;
      if (offset < start) return false;
      if (offset < start + insertion.text.length) return true;
      shift += insertion.text.length;
    }
    return false;
  }

  toOriginalPosition(position: TypeshadePosition): TypeshadePosition {
    const p = clampPosition(this.projectedFile.text, position.line, position.character);
    const offset = this.projectedFile.getPositionOfLineAndCharacter(p.line, p.character);
    return this.originalFile.getLineAndCharacterOfPosition(this.toOriginal(offset));
  }
}

export type ProjectionLookup = (uri: string) => Projection | undefined;

export function mapToOriginal<T>(value: T, uri: string, lookup: ProjectionLookup): T {
  if (Array.isArray(value)) return value.map((v) => mapToOriginal(v, uri, lookup)) as T;
  if (value === null || typeof value !== 'object') return value;
  const o = value as Record<string, unknown>;
  const at = typeof o['uri'] === 'string' ? (o['uri'] as string) : uri;
  const projection = lookup(at);
  if (typeof o['line'] === 'number' && typeof o['character'] === 'number') {
    if (!projection || projection.isIdentity) return value;
    const p = projection.toOriginalPosition({ line: o['line'], character: o['character'] });
    return { ...o, line: p.line, character: p.character } as T;
  }
  const keys = Object.keys(o);
  if (keys.length === 2 && typeof o['start'] === 'number' && typeof o['length'] === 'number') {
    if (!projection || projection.isIdentity) return value;
    const start = projection.toOriginal(o['start']);
    const end = projection.toOriginal(o['start'] + o['length']);
    return { start, length: end - start } as T;
  }
  const out: Record<string, unknown> = {};
  for (const key of keys) out[key] = mapToOriginal(o[key], at, lookup);
  return out as T;
}
