// Implements: Rule 12.7

import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  GetAccessorDeclaration,
  MethodDeclaration,
  Node,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isCallExpression,
  isClassLikeDeclaration,
  isDecorator,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isReturnStatement,
} from 'typescript/ast/is';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import type { ShaderType } from '../core/ir/types.js';
import type { ImportHooks } from '../compiler/ts/link.js';
import { inferredReturnAt } from '../compiler/ts/symbols.js';
import { clampPosition } from './positions.js';
import type { TypeshadePosition } from './types.js';
import { hiddenLibraryTypes } from '../compiler/ts/type-map/hiding-declarations.js';
import { typeSpelling } from './projection/spelling.js';
import { hiddenMemberInsertions } from './projection/hidden-members.js';
import { hiddenShortNameInsertions } from './projection/vector-type-arguments.js';
import {
  fieldCandidates,
  listCandidates,
  logicalBitwiseOperations,
  operatorCandidates,
  reduceCandidates,
} from './projection/candidates.js';
import { patternValueCandidates } from './projection/pattern-values.js';
import { hasOperator } from './projection/erasing-operators.js';
import { analyseWritten, type ownSentences } from './projection/written-analysis.js';
import type { LiteralInsertion } from './projection/inserted-text.js';
import { computedLengthForms, lengthInsertions } from './projection/computed-length.js';
import { lengthNameInsertions, lengthNames } from './projection/length-names.js';

export interface Insertion {
  readonly at: number;
  readonly text: string;
  readonly leads?: boolean;
  readonly repeats?: number;
  readonly literal?: LiteralInsertion;
}

export function planInsertions(
  text: string,
  fileName: string,
  imports?: ImportHooks,
  analyse = () => analyseWritten(text, fileName, imports),
): Insertion[] {
  const syntax = parseSourceFile(fileName, text);
  const fromSyntax = [...hiddenShortNameInsertions(syntax), ...hiddenMemberInsertions(syntax)].sort(
    (a, b) => a.at - b.at,
  );
  if (
    operatorCandidates(syntax).length === 0 &&
    functionCandidates(syntax).length === 0 &&
    fieldCandidates(syntax).length === 0 &&
    reduceCandidates(syntax).length === 0 &&
    logicalBitwiseOperations(syntax).length === 0 &&
    listCandidates(syntax).length === 0 &&
    patternValueCandidates(syntax).length === 0 &&
    computedLengthForms(syntax).length === 0 &&
    lengthNames(syntax).length === 0
  ) {
    return fromSyntax;
  }
  const compiled = analyse();
  if (!compiled?.result.hasDirective) return fromSyntax;
  const { result: analysis, sourceFile: tree } = compiled;
  const spelling = typeSpelling(compiled, hiddenLibraryTypes(tree));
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
  const out: Insertion[] = [...fromSyntax];
  for (const name of fieldCandidates(tree)) {
    const type = fieldTypes.get(name.getStart(tree));
    const spelled =
      type === undefined || (type.kind !== 'scalar' && type.kind !== 'f64')
        ? spelling.sizedArray(type, name.parent)
        : spelling.member(type);
    if (spelled !== undefined) out.push({ at: name.getEnd(), text: `: ${spelled}` });
  }
  for (const name of operatorCandidates(tree)) {
    const type = byNameStart.get(name.getStart(tree));
    const spelled = type === undefined ? undefined : spelling.ambient(type);
    if (spelled !== undefined) out.push({ at: name.getEnd(), text: `: ${spelled}` });
  }
  for (const name of listCandidates(tree)) {
    const at = name.getStart(tree);
    const spelled = spelling.sizedArray(byNameStart.get(at) ?? fieldTypes.get(at), undefined);
    if (spelled !== undefined) out.push({ at: name.getEnd(), text: `: ${spelled}` });
  }
  const sf = tree;
  for (const fn of functionCandidates(sf)) {
    const type = inferredReturnAt(sf, fn.getStart(sf));
    const spelled =
      type === undefined
        ? undefined
        : (spelling.member(type) ??
          (type.kind === 'struct' && isEntryFunction(fn) ? spelling.author(type) : undefined));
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
  const declaredType = (name: Node): ShaderType | undefined =>
    byNameStart.get(name.getStart(sf)) ?? fieldTypes.get(name.getStart(sf));
  out.push(...lengthInsertions(sf, typeOf, declaredType), ...lengthNameInsertions(sf));
  for (const call of reduceCandidates(sf)) {
    const type = typeOf(call);
    const spelled = type === undefined ? undefined : spelling.member(type);
    if (spelled === undefined) continue;
    const receiver = typeOf((call.expression as PropertyAccessExpression).expression);
    const size = receiver?.kind === 'array' && !receiver.sizeOverride ? receiver.size : undefined;
    const args = size === undefined ? spelled : `${spelled}, ${String(size)}`;
    out.push({ at: call.expression.getEnd(), text: `<${args}>` });
  }
  for (const op of logicalBitwiseOperations(sf)) {
    const type = typeOf(op);
    if (type?.kind !== 'scalar' || type.scalar !== 'bool') continue;
    out.push({ at: op.getStart(sf), text: '((' });
    out.push({ at: op.getEnd(), text: `) as unknown as ${spelling.library('bool')})` });
  }
  for (const value of patternValueCandidates(sf)) {
    const type = typeOf(value);
    const spelled =
      type?.kind === 'vec' || type?.kind === 'mat' ? spelling.ambient(type) : undefined;
    if (spelled === undefined) continue;
    out.push({ at: value.getStart(sf), text: '((' });
    out.push({ at: value.getEnd(), text: `) as unknown as ${spelled})` });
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

export class Projection {
  readonly projected: string;
  private readonly originalFile: SourceFile;
  private readonly projectedFile: SourceFile;

  constructor(
    readonly original: string,
    readonly insertions: readonly Insertion[],
    readonly writtenSentences: () => ReturnType<typeof ownSentences> = () => [],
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
      if (insertion.at < offset || insertion.leads === true || insertion.text.startsWith('(')) {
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
      const inside = offset - start;
      if (inside < insertion.text.length)
        return insertion.at + (inside <= (insertion.repeats ?? 0) ? inside : 0);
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
