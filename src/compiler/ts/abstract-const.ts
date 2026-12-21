// Implements: Rule 5.1, Rule 5.2 (docs/language-design.md; traced in reqs/).

import { hasNoWrittenResult, hasNoWrittenType } from './written-annotation.js';
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  BinaryExpression,
  BinaryOperator,
  BindingElement,
  BindingName,
  ClassElement,
  ClassLikeDeclaration,
  ConciseBody,
  Expression,
  FunctionExpression,
  GetAccessorDeclaration,
  Identifier,
  InterfaceDeclaration,
  MethodDeclaration,
  MethodSignatureDeclaration,
  Node,
  NodeArray,
  ParameterDeclaration,
  PropertyAccessExpression,
  PropertyDeclaration,
  PropertySignatureDeclaration,
  ReturnStatement,
  SetAccessorDeclaration,
  SignatureDeclaration,
  SourceFile,
  TypeElement,
  TypeNode,
  TypeParameterDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import {
  canHaveModifiers,
  isArrayBindingPattern,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isBindingElement,
  isBlock,
  isCallExpression,
  isCaseOrDefaultClause,
  isCatchClause,
  isClassDeclaration,
  isClassElement,
  isClassExpression,
  isConditionalExpression,
  isConstructorDeclaration,
  isDeleteExpression,
  isElementAccessExpression,
  isEnumDeclaration,
  isExpression,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isFunctionTypeNode,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNewExpression,
  isNonNullExpression,
  isNumericLiteral,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isOmittedExpression,
  isParameterDeclaration,
  isParameterPropertyDeclaration,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isReturnStatement,
  isSatisfiesExpression,
  isSetAccessorDeclaration,
  isShorthandPropertyAssignment,
  isSourceFile,
  isStringLiteral,
  isTaggedTemplateExpression,
  isTypeAliasDeclaration,
  isTypeAssertion,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { divisionOrigin, writtenDivisionsOf } from './abstract-const/written-divisions.js';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { f32T, f64T, i32T, u32T } from '../../core/ir/types.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { makeDiagnostic, noteUse } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import type { AbstractConstDecl, AbstractConstRead } from './symbols.js';
import { loweredTypeOf } from './symbols.js';
import {
  constantTree,
  ARITH,
  reachedBy,
  COUNTING_BUILTINS,
  ONE,
  constantValue,
  isBitwise,
  maskValue,
  wrapList,
  BITWISE,
  isShift,
  bitOperands,
  isTreeSource,
  eachValueChild,
  COMPOUND_BASE,
  integerWrittenLiteral,
  containsPart,
  destructuringSource,
  peerOperands,
  isBigNumber,
  returnsOf,
  scalarOfTypeText,
  skipParenNodes,
  typeScriptBitOp,
  writtenBitTree,
  writtenNumber,
  writtenResultText,
  writtenTypeText,
} from './abstract-const/written-syntax.js';
import {
  floatPositionOperands,
  identifiersNamed,
  inIntegerSlot,
  isTypedConstructor,
  nodeAtOffset,
  nodeSpanning,
  regionOf,
  skipParenUp,
} from './abstract-const/syntax-lookup.js';
import { carriedParts, genericArgument } from './abstract-const/carried-parts.js';
import { calleeAt, functionNamed } from './abstract-const/callee-at.js';
import { TYPED_BUILTIN, writtenConversion } from './abstract-const/written-conversion.js';
import { exportedConstant, exportedFunction } from './abstract-const/exported.js';
export {
  exportedConstant,
  exportedConstantNames,
  markExportedConstants,
} from './abstract-const/exported.js';
import { saysDivisionAgain } from './abstract-const/division-repeat.js';
import { floatStored } from './abstract-const/float-valued.js';
import { groupExecutions } from './abstract-const/trip-count.js';
import { absOfI32Minimum, readingsSentenceOf } from './abstract-const/readings-sentence.js';
import { provesI32Minimum } from './abstract-const/i32-minimum.js';
import {
  READING_DEPTH,
  READING_ROUNDS,
  READING_STEP_LIMIT,
  AGREEING,
  CONGRUENT,
  UNKNOWN,
  UNPROVEN,
  agreeingBound,
  boundedReadings,
  heldByTreeVariable,
  mergedPicks,
  exactSigned,
  signedPair,
  signedReading,
  plainUnproven,
  pastInt32,
  provenDiffering,
  markReassigned,
  readingValue,
  sameReadings,
  type Reading,
} from './abstract-const/reading.js';
import type { AbstractConst, Carried, IntegerRead, Origin } from './abstract-const/types.js';
import { builtinReadingsOf } from './abstract-const/builtin-readings.js';
import * as flow from './abstract-const/reaching.js';
import { heldWraps, readsNegativeAsWgsl } from './abstract-const/held-use.js';
import { declarationOf } from './abstract-const/declaration-of.js';
import { divisionEdits as buildDivisionEdits } from './remedies/candidates.js';
import { NO_DIVISION } from './remedies/contracts.js';
import type {
  BatchItem,
  DivisionEdit,
  DivisionEditCheck,
  SourceChange,
} from './remedies/contracts.js';
import { checkModuleEdits, compilingCheckedEdit } from './remedies/validate.js';
import { programFileOf, writtenRange, writtenText } from './written-context.js';
export type { DivisionEditCheck } from './remedies/contracts.js';
export { checkedEditCompiles, compilingCheckedEdit } from './remedies/validate.js';

interface Division {
  readonly node: BinaryExpression;
  readonly reads: readonly AbstractConst[];
  asked?: 'i32' | 'u32';
  anyInteger?: boolean;
}

const readByExpr = new WeakMap<Expr, AbstractConst>();
interface NodeMarks {
  readonly read: Map<Node, AbstractConst>;
  readonly carried: Map<Node, Carried>;
  readonly lowerings: Map<Node, ReadLowering[]>;
  readonly decls: Map<Node, AbstractConst>;
}
interface ReadLowering {
  type: ShaderType | null;
}
const nodeMarks = new WeakMap<SourceFile, NodeMarks>();
function marksOf(node: Node): NodeMarks {
  const sf = node.getSourceFile();
  let marks = nodeMarks.get(sf);
  if (marks === undefined)
    nodeMarks.set(
      sf,
      (marks = { read: new Map(), carried: new Map(), lowerings: new Map(), decls: new Map() }),
    );
  return marks;
}
const readByNode = {
  get: (node: Node): AbstractConst | undefined => marksOf(node).read.get(node),
  has: (node: Node): boolean => marksOf(node).read.has(node),
  set: (node: Node, info: AbstractConst): void => void marksOf(node).read.set(node, info),
};
const byDeclName = new WeakMap<SourceFile, Map<string, AbstractConst>>();
const divisionsOf = new WeakMap<SourceFile, Map<Node, Division>>();
const divisionByNode = new WeakMap<Node, Division>();

export function abstractTreeOf(
  node: Expression,
):
  | { readonly value: number; readonly integerWritten: boolean; readonly reads: AbstractConst[] }
  | undefined {
  const inner = skipParenNodes(node);
  if (isNumericLiteral(inner)) {
    return {
      value: Number(inner.text),
      integerWritten: integerWrittenLiteral(inner),
      reads: [],
    };
  }
  const read = readByNode.get(inner);
  if (read !== undefined) {
    return { value: read.value, integerWritten: read.integerWritten, reads: [read] };
  }
  if (isPrefixUnaryExpression(inner) && inner.operator === SyntaxKind.MinusToken) {
    const a = abstractTreeOf(inner.operand);
    return a === undefined ? undefined : { ...a, value: -a.value };
  }
  if (isBinaryExpression(inner) && ARITH.has(inner.operatorToken.kind)) {
    const a = abstractTreeOf(inner.left);
    const b = abstractTreeOf(inner.right);
    if (a === undefined || b === undefined) return undefined;
    const k = inner.operatorToken.kind;
    const value =
      k === SyntaxKind.PlusToken
        ? a.value + b.value
        : k === SyntaxKind.MinusToken
          ? a.value - b.value
          : k === SyntaxKind.AsteriskToken
            ? a.value * b.value
            : k === SyntaxKind.SlashToken
              ? a.value / b.value
              : a.value % b.value;
    return {
      value,
      integerWritten: a.integerWritten && b.integerWritten,
      reads: [...a.reads, ...b.reads],
    };
  }
  return undefined;
}

export function abstractConstFor(
  name: string,
  nameNode: Node,
  initializer: Expression,
  keyword: 'const' | 'static' = 'const',
): AbstractConst | undefined {
  const tree = abstractTreeOf(initializer);
  if (tree === undefined) return undefined;
  const info: AbstractConst = {
    name,
    value: tree.value,
    integerWritten: tree.integerWritten,
    keyword,
    nameNode,
    written: writtenText(initializer).replace(/\s+/g, ' '),
    sources: tree.reads,
    integerReads: [],
  };
  marksOf(nameNode).decls.set(nameNode, info);
  for (const leaf of readLeaves(initializer)) settleRead(leaf, null);
  return info;
}

const projectedAnnotations = new WeakMap<SourceFile, ReadonlySet<number>>();

export function markProjectedAnnotations(
  sourceFile: SourceFile,
  starts: readonly number[],
  lengths?: readonly number[],
): void {
  projectedAnnotations.set(sourceFile, new Set(starts));
  if (lengths === undefined) projectedSpans.delete(sourceFile);
  else
    projectedSpans.set(
      sourceFile,
      starts.map((at, i) => ({ at, length: lengths[i] ?? 0 })),
    );
}
const projectedReaders = new WeakMap<
  (fileName: string) => string | undefined,
  (fileName: string) => readonly number[] | undefined
>();

export function markProjectedReader(
  readDocument: (fileName: string) => string | undefined,
  offsets: (fileName: string) => readonly number[] | undefined,
): void {
  projectedReaders.set(readDocument, offsets);
}

export function projectedReaderOf(
  readDocument: (fileName: string) => string | undefined,
): ((fileName: string) => readonly number[] | undefined) | undefined {
  return projectedReaders.get(readDocument);
}

export function projectedAnnotationStarts(sourceFile: SourceFile): ReadonlySet<number> | undefined {
  return projectedAnnotations.get(sourceFile);
}

const projectedSpans = new WeakMap<
  SourceFile,
  readonly { readonly at: number; readonly length: number }[]
>();

export { hasNoWrittenType, hasNoWrittenResult };

export function recordModuleAbstractConst(
  sourceFile: SourceFile,
  irName: string,
  info: AbstractConst,
): void {
  let table = byDeclName.get(sourceFile);
  if (table === undefined) byDeclName.set(sourceFile, (table = new Map()));
  table.set(irName, info);
}

export function resetAbstractConsts(sourceFile: SourceFile): void {
  byDeclName.delete(sourceFile);
  divisionsOf.delete(sourceFile);
  writtenDivisionsOf.delete(sourceFile);
  readingsRefusalsOf.delete(sourceFile);
  quotientReadsOf.delete(sourceFile);
  checkedRefusalsOf.delete(sourceFile);
  nodeMarks.delete(sourceFile);
  carriedByFunction.delete(sourceFile);
}

export function moduleAbstractConst(
  sourceFile: SourceFile | undefined,
  irName: string,
): AbstractConst | undefined {
  return sourceFile === undefined ? undefined : byDeclName.get(sourceFile)?.get(irName);
}

const readTypes = new Map<AbstractConst, ShaderType>();

export function readTypeFor(info: AbstractConst | undefined): ShaderType | undefined {
  return info === undefined ? undefined : readTypes.get(info);
}

export function withReadTypes<T>(types: ReadonlyMap<AbstractConst, ShaderType>, lower: () => T): T {
  for (const [info, type] of types) readTypes.set(info, type);
  try {
    return lower();
  } finally {
    readTypes.clear();
  }
}

export function markAbstractRead<E extends Expr>(
  expr: E,
  node: Node,
  info: AbstractConst | undefined,
): E {
  if (info !== undefined) {
    readByExpr.set(expr, info);
    readByNode.set(node, info);
    lowerRead(node, expr.type);
  }
  return expr;
}

let peeking = 0;

export function peekingReads<T>(lower: () => T): T {
  peeking++;
  try {
    return lower();
  } finally {
    peeking--;
  }
}

export function unpeekedReads<T>(lower: () => T): T {
  const outer = peeking;
  peeking = 0;
  try {
    return lower();
  } finally {
    peeking = outer;
  }
}

export function noteFoldedRead(node: Expression, type: ShaderType): void {
  const tree = abstractTreeOf(node);
  if (tree === undefined) return;
  const integer = type.kind === 'scalar' && (type.scalar === 'i32' || type.scalar === 'u32');
  const read = integer && !tree.integerWritten ? null : type;
  for (const leaf of readLeaves(node)) settleRead(leaf, read);
}

function lowerRead(node: Node, type: ShaderType): void {
  if (peeking > 0) return;
  const { lowerings } = marksOf(node);
  const seen = lowerings.get(node);
  if (seen === undefined) lowerings.set(node, [{ type }]);
  else seen.push({ type });
}

function settleRead(node: Node, type: ShaderType | null): void {
  if (peeking > 0) return;
  const latest = marksOf(node).lowerings.get(node)?.at(-1);
  if (latest !== undefined) latest.type = type;
}

export function noteForcedRead(
  node: Node,
  info: AbstractConst | undefined,
  type: ShaderType,
): void {
  if (info !== undefined) lowerRead(node, type);
}

function readLeaves(node: Expression): Node[] {
  const inner = skipParenNodes(node);
  if (readByNode.has(inner)) return [inner];
  if (isPrefixUnaryExpression(inner) && inner.operator === SyntaxKind.MinusToken)
    return readLeaves(inner.operand);
  if (isBinaryExpression(inner) && ARITH.has(inner.operatorToken.kind))
    return [...readLeaves(inner.left), ...readLeaves(inner.right)];
  return [];
}

export function noteF64Read(node: Expression, type: ShaderType): void {
  for (const leaf of readLeaves(node)) settleRead(leaf, type);
}

export function noteCastRead(node: Expression, name: string): void {
  const tree = abstractTreeOf(node);
  if (tree === undefined) return;
  const type =
    name === 'f64'
      ? f64T
      : (name === 'i32' || name === 'u32') && tree.integerWritten
        ? name === 'u32'
          ? u32T
          : i32T
        : null;
  for (const leaf of readLeaves(node)) settleRead(leaf, type);
}

export function abstractConstFacts(sourceFile: SourceFile): {
  readonly decls: AbstractConstDecl[];
  readonly reads: AbstractConstRead[];
} {
  const marks = nodeMarks.get(sourceFile);
  if (marks === undefined) return { decls: [], reads: [] };
  const decls: AbstractConstDecl[] = [];
  for (const [node, info] of marks.decls) {
    if (info.keyword !== 'const' && info.keyword !== 'static') continue;
    const start = node.getStart(sourceFile);
    decls.push({
      fileName: sourceFile.fileName,
      start,
      length: node.getEnd() - start,
      keyword: info.keyword,
      written: info.written,
      integerWritten: info.integerWritten,
    });
  }
  const reads: AbstractConstRead[] = [];
  for (const [node, lowerings] of marks.lowerings) {
    const first = lowerings[0]?.type ?? null;
    const one =
      first !== null &&
      lowerings.every((l) => l.type !== null && JSON.stringify(l.type) === JSON.stringify(first));
    const start = node.getStart(sourceFile);
    reads.push({ start, length: node.getEnd() - start, type: one ? first : null });
  }
  return { decls, reads };
}

const carriedByNode = {
  get: (node: Node): Carried | undefined => marksOf(node).carried.get(node),
  has: (node: Node): boolean => marksOf(node).carried.has(node),
  set: (node: Node, carried: Carried): void => void marksOf(node).carried.set(node, carried),
};
const carriedByFunction = new WeakMap<SourceFile, Map<string, Carried>>();

export function markCarriedRead<E extends Expr>(
  expr: E,
  node: Node,
  carried: Carried | undefined,
): E {
  if (carried !== undefined) carriedByNode.set(node, carried);
  return expr;
}

export function carriedBy(
  keyword: 'let' | 'const',
  name: string,
  initializer: Expression,
  initType: ShaderType,
  isBuiltin: (name: string) => boolean,
): Carried | undefined {
  const origin = originOf(initializer, isBuiltin);
  if (origin === undefined) return undefined;
  if (origin.reaches.length === 0 && !(initType.kind === 'scalar' && initType.scalar === 'f32')) {
    return undefined;
  }
  return {
    ...origin,
    variable: {
      keyword,
      name,
      init: writtenText(initializer).replace(/\s+/g, ' '),
      type: initType.kind === 'scalar' ? initType.scalar : 'f32',
    },
  };
}

export function noteCarriedReturn(
  sourceFile: SourceFile,
  irName: string,
  value: Expression,
  isBuiltin: (name: string) => boolean,
): void {
  const origin = originOf(value, isBuiltin);
  if (origin === undefined || origin.reaches.length === 0) return;
  let table = carriedByFunction.get(sourceFile);
  if (table === undefined) carriedByFunction.set(sourceFile, (table = new Map()));
  const before = table.get(irName);
  table.set(irName, {
    reaches: [...new Set([...(before?.reaches ?? []), ...origin.reaches])],
    float: (before?.float ?? false) || origin.float,
  });
}

export function carriedByCall(sourceFile: SourceFile, irName: string): Carried | undefined {
  return carriedByFunction.get(sourceFile)?.get(irName);
}

export function isIntegerWrittenRead(node: Expression): boolean {
  const info = readByNode.get(skipParenNodes(node));
  return info?.integerWritten === true && !readTypes.has(info);
}

export function isAbstractRead(node: Expression): boolean {
  const info = readByNode.get(skipParenNodes(node));
  return info !== undefined && !readTypes.has(info);
}

export function abstractLiteralOf(expr: Expr): Expr | undefined {
  let found = false;
  const walk = (e: Expr): number | undefined => {
    const read = readByExpr.get(e);
    if (read !== undefined) {
      found = true;
      return read.value;
    }
    if (e.op === 'lit') return typeof e.value === 'number' ? e.value : undefined;
    if (e.op === 'unop') {
      const a = walk(e.a);
      return a === undefined ? undefined : -a;
    }
    if (e.op === 'binop' && ['+', '-', '*', '/', '%'].includes(e.bop)) {
      const a = walk(e.a);
      const b = walk(e.b);
      if (a === undefined || b === undefined) return undefined;
      if ((e.bop === '/' || e.bop === '%') && b === 0) return undefined;
      return e.bop === '+'
        ? a + b
        : e.bop === '-'
          ? a - b
          : e.bop === '*'
            ? a * b
            : e.bop === '/'
              ? a / b
              : a % b;
    }
    return undefined;
  };
  const value = walk(expr);
  return found && value !== undefined ? { op: 'lit', type: f32T, value } : undefined;
}

function withSources(info: AbstractConst, into = new Set<AbstractConst>()): Set<AbstractConst> {
  if (into.has(info)) return into;
  into.add(info);
  for (const source of info.sources) withSources(source, into);
  return into;
}

export function noteIntegerRead(node: Expression, type: 'i32' | 'u32'): void {
  const tree = abstractTreeOf(node);
  if (tree === undefined || !tree.integerWritten) return;
  for (const read of tree.reads) {
    for (const info of withSources(read)) info.integerReads.push({ type, node });
  }
  for (const leaf of readLeaves(node)) settleRead(leaf, type === 'u32' ? u32T : i32T);
}

function holds(node: Node, inner: Node): boolean {
  for (let at: Node | undefined = inner; at !== undefined; at = at.parent) {
    if (at === node) return true;
  }
  return false;
}

export function noteIntegerContext(
  node: Expression,
  type: 'i32' | 'u32',
  anyInteger = false,
): void {
  const visit = (n: Node): void => {
    const division = divisionByNode.get(n);
    if (division !== undefined && division.asked === undefined) {
      division.asked = type;
      division.anyInteger = anyInteger;
    }
    n.forEachChild(visit);
  };
  visit(node);
}

const CASTS: ReadonlySet<string> = new Set(['f32', 'f64', 'i32', 'u32', 'bool']);

export function originOf(
  node: Expression,
  isBuiltin: (name: string) => boolean,
): Origin | undefined {
  const inner = skipParenNodes(node);
  if (isNumericLiteral(inner)) return { reaches: [], float: !integerWrittenLiteral(inner) };
  const read = readByNode.get(inner);
  if (read !== undefined) return { reaches: [read], float: !read.integerWritten };
  const carried = carriedByNode.get(inner);
  if (carried !== undefined) return { reaches: carried.reaches, float: carried.float };
  if (
    isAsExpression(inner) ||
    isSatisfiesExpression(inner) ||
    isTypeAssertion(inner) ||
    isNonNullExpression(inner)
  ) {
    return originOf(inner.expression, isBuiltin);
  }
  if (
    isPrefixUnaryExpression(inner) &&
    (inner.operator === SyntaxKind.MinusToken || inner.operator === SyntaxKind.PlusToken)
  ) {
    return originOf(inner.operand, isBuiltin);
  }
  const all = (parts: readonly Expression[]): Origin | undefined => {
    const reaches: AbstractConst[] = [];
    let float = false;
    for (const part of parts) {
      const one = originOf(part, isBuiltin);
      if (one === undefined) return undefined;
      reaches.push(...one.reaches);
      float ||= one.float;
    }
    return { reaches, float };
  };
  if (
    isBinaryExpression(inner) &&
    (ARITH.has(inner.operatorToken.kind) ||
      BITWISE.has(inner.operatorToken.kind) ||
      inner.operatorToken.kind === SyntaxKind.AsteriskAsteriskToken)
  ) {
    return all([inner.left, inner.right]);
  }
  if (isConditionalExpression(inner)) return all([inner.whenTrue, inner.whenFalse]);
  if (isPropertyAccessExpression(inner)) {
    return isIdentifier(inner.expression) && inner.expression.text === 'Math'
      ? undefined
      : originOf(inner.expression, isBuiltin);
  }
  if (isElementAccessExpression(inner)) return originOf(inner.expression, isBuiltin);
  if (isCallExpression(inner) && isTypedConstructor(inner)) return undefined;
  if (isCallExpression(inner) && inner.arguments.length > 0) {
    const callee = inner.expression;
    const builtin =
      (isIdentifier(callee) && !CASTS.has(callee.text) && isBuiltin(callee.text)) ||
      (isPropertyAccessExpression(callee) &&
        isIdentifier(callee.expression) &&
        callee.expression.text === 'Math');
    if (builtin) {
      const select = isIdentifier(callee) && callee.text === 'select';
      return all(select ? inner.arguments.slice(0, 2) : [...inner.arguments]);
    }
  }
  return undefined;
}

export function hasOrigin(node: Expression, isBuiltin: (name: string) => boolean): boolean {
  return (originOf(node, isBuiltin)?.reaches.length ?? 0) > 0;
}

export function noteAbstractDivision(
  node: BinaryExpression,
  sourceFile: SourceFile,
  isBuiltin: (name: string) => boolean,
): void {
  const k = node.operatorToken.kind;
  if (k !== SyntaxKind.SlashToken && k !== SyntaxKind.SlashEqualsToken) return;
  const left = originOf(node.left, isBuiltin);
  const right = originOf(node.right, isBuiltin);
  if (left === undefined || right === undefined) return;
  if (left.float || right.float) return;
  const reads = [...left.reaches, ...right.reaches];
  let table = divisionsOf.get(sourceFile);
  if (table === undefined) divisionsOf.set(sourceFile, (table = new Map()));
  const division: Division = { node, reads };
  table.set(node, division);
  divisionByNode.set(node, division);
}

function originLeaves(node: Node): Node[] {
  const out: Node[] = [];
  const visit = (n: Node): void => {
    if (readByNode.has(n) || (carriedByNode.get(n)?.reaches.length ?? 0) > 0) out.push(n);
    else n.forEachChild(visit);
  };
  visit(node);
  return out;
}

function withOriginsConverted(
  node: Node,
  type: string,
  sourceFile: SourceFile,
  raw = false,
): string {
  const range = (a: number, b: number) =>
    raw ? sourceFile.text.slice(a, b) : writtenRange(sourceFile, a, b);
  const text = (n: Node) => (raw ? n.getText(sourceFile) : writtenText(n));
  const start = node.getStart(sourceFile);
  let out = '';
  let at = start;
  for (const n of originUnits(node, type)) {
    out += range(at, n.getStart(sourceFile));
    out += `${type}(${text(isParenthesizedExpression(n) ? n.expression : n)})`;
    at = n.getEnd();
  }
  return (out + range(at, node.getEnd())).replace(/\s+/g, ' ');
}

function originUnits(node: Node, type: string): Node[] {
  const wrapped = new Set<Node>();
  const float = type === 'f32' || type === 'f64';
  for (const leaf of originLeaves(node)) {
    if (float && inIntegerSlot(leaf, node)) continue;
    let at: Node = leaf;
    if (type === 'f32' || type === 'f64') {
      for (
        let up: Node | undefined = leaf.parent;
        up !== undefined && up !== node.parent;
        up = up.parent
      ) {
        if (isBitwise(up)) at = up;
        if (up === node) break;
      }
    }
    const paren = at.parent;
    wrapped.add(
      paren !== undefined &&
        isParenthesizedExpression(paren) &&
        paren !== node &&
        holds(node, paren)
        ? paren
        : at,
    );
  }
  const outer = [...wrapped].filter(
    (n) => ![...wrapped].some((other) => other !== n && holds(other, n)),
  );
  return outer.sort((x, y) => x.pos - y.pos);
}

const ANOTHER_READ = 'where another line reads it, and no operand of';

export function isAbstractDivisionRefusal(d: {
  readonly code?: string | undefined;
  readonly message: string;
}): boolean {
  return d.code === TS_CODES.TYPE_MISMATCH && d.message.includes(NO_DIVISION);
}

function divisionEdits(
  info: AbstractConst,
  read: { readonly type: 'i32' | 'u32' },
  division: {
    readonly node: BinaryExpression;
    readonly asked?: 'i32' | 'u32';
    readonly anyInteger?: boolean;
  },
  sourceFile: SourceFile,
): DivisionEdit[] {
  const variable =
    division.node.operatorToken.kind === SyntaxKind.SlashEqualsToken
      ? carriedByNode.get(skipParenNodes(division.node.left))?.variable
      : undefined;
  return buildDivisionEdits(info, read, division, sourceFile, variable, (type) =>
    convertedEdit(division.node, type, sourceFile),
  );
}

function readerWithin(read: Node, division: Node): Node | undefined {
  if (!holds(division, read) || read === division) return undefined;
  for (let at = read.parent; at !== undefined && at !== division; at = at.parent) {
    if (isBinaryExpression(at) || isPrefixUnaryExpression(at)) return at;
  }
  return undefined;
}

function divisionSentence(
  info: AbstractConst,
  read: { readonly type: 'i32' | 'u32'; readonly node?: Node },
  node: BinaryExpression,
  edit: DivisionEdit | null,
  sourceFile: SourceFile,
  allowed?: readonly string[],
): string {
  const reader = read.node === undefined ? undefined : readerWithin(read.node, node);
  const where =
    reader === undefined
      ? ANOTHER_READ
      : `where "${writtenText(reader).replace(/\s+/g, ' ')}" reads it, and no operand of`;
  const written = writtenText(node).replace(/\s+/g, ' ');
  const direct = originLeaves(node).find((leaf) => readByNode.get(leaf as Expression) === info);
  const subject = direct !== undefined ? writtenText(direct) : info.name;
  const operator = node.operatorToken.getText(sourceFile);
  const what =
    info.openCounter === true
      ? `"${subject}" is the counter of a "for" that is not counted, and no use gives it a ` +
        `type. No operand of`
      : `"${subject}" is ${read.type === 'u32' ? 'a u32' : 'an i32'} ${where}`;
  let remedy: string;
  if (edit !== null) remedy = `Write "${edit.text}" for the ${edit.kind} division.`;
  else if (node.operatorToken.kind === SyntaxKind.SlashEqualsToken) {
    const name =
      carriedByNode.get(skipParenNodes(node.left))?.variable?.name ?? writtenText(node.left);
    const types = [...(allowed ?? ['i32', 'u32', 'f32'])];
    const list =
      types.length <= 1 ? (types[0] ?? '') : `${types.slice(0, -1).join(', ')} or ${types.at(-1)!}`;
    remedy = `Declare "${name}" with ${list} to choose the division.`;
  } else {
    remedy = genericDivisionRemedy(
      originUnits(node, 'f32').map((n) =>
        writtenText(isParenthesizedExpression(n) ? n.expression : n).replace(/\s+/g, ' '),
      ),
      allowed,
      { node, constant: true },
    );
  }
  return `${what} "${written}" has a declared type, so the "${operator}" ${NO_DIVISION}. ${remedy}`;
}

function convertedEdit(node: BinaryExpression, type: string, sourceFile: SourceFile): DivisionEdit {
  return {
    kind: type === 'f32' ? 'float' : 'integer',
    text: withOriginsConverted(node, type, sourceFile),
    change: {
      start: node.getStart(sourceFile),
      end: node.getEnd(),
      text: withOriginsConverted(node, type, sourceFile, true),
    },
  };
}

export function abstractDivisionMessage(
  info: AbstractConst,
  read: { readonly type: 'i32' | 'u32' },
  division: {
    readonly node: BinaryExpression;
    readonly asked?: 'i32' | 'u32';
    readonly anyInteger?: boolean;
  },
  sourceFile: SourceFile,
): string {
  const edit = divisionEdits(info, read, division, sourceFile)[0]!;
  return divisionSentence(info, read, division.node, edit, sourceFile);
}

export {
  noteWrittenDivision,
  noteWrittenDivisionRead,
} from './abstract-const/written-divisions.js';

const quotientReadsOf = new WeakMap<SourceFile, Node[]>();

export function noteQuotientRead(node: Node): void {
  const sourceFile = node.getSourceFile();
  let reads = quotientReadsOf.get(sourceFile);
  if (reads === undefined) quotientReadsOf.set(sourceFile, (reads = []));
  reads.push(node);
}

export interface CheckedRefusal {
  readonly node: Node;
  readonly peer: () => string | undefined;
  readonly edit: (type: 'f32' | 'i32' | 'u32') => string;
  readonly current: () => TsCompilerDiagnostic | undefined;
  readonly restate: (edit: string | null, allowed?: readonly string[]) => void;
}

const checkedRefusalsOf = new WeakMap<SourceFile, CheckedRefusal[]>();

export function noteCheckedRefusal(sourceFile: SourceFile, refusal: CheckedRefusal): void {
  let list = checkedRefusalsOf.get(sourceFile);
  if (list === undefined) checkedRefusalsOf.set(sourceFile, (list = []));
  list.push(refusal);
}

const zeroDivisions = new WeakSet<Node>();

export function noteZeroDivision(node: Node): void {
  zeroDivisions.add(node);
}

export function reportAbstractDivisions(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  check?: DivisionEditCheck,
): void {
  const refused: { division: Division; info: AbstractConst; read: IntegerRead }[] = [];
  for (const division of divisionsOf.get(sourceFile)?.values() ?? []) {
    if (zeroDivisions.has(division.node)) continue;
    let found: { info: AbstractConst; read: IntegerRead } | undefined;
    let inside: { info: AbstractConst; read: IntegerRead } | undefined;
    for (const reached of division.reads) {
      for (const info of withSources(reached)) {
        const read = info.integerReads.find((r) => !holds(r.node, division.node));
        if (read === undefined) continue;
        if (holds(division.node, read.node)) inside ??= { info, read };
        else found ??= { info, read };
      }
    }
    found ??= inside;
    if (found !== undefined) refused.push({ division, ...found });
  }
  const outer = refused.filter(
    ({ division }) =>
      !refused.some(
        (other) => other.division !== division && holds(other.division.node, division.node),
      ),
  );
  const batch: { node: Node; peer?: Scalar; build: (cx: FlowContext) => BatchItem }[] = [];
  const replace = (from: TsCompilerDiagnostic, to: TsCompilerDiagnostic): TsCompilerDiagnostic => {
    const i = diagnostics.indexOf(from);
    if (i >= 0) diagnostics[i] = to;
    return to;
  };
  const dropRepeats = (node: Node): void => {
    for (let i = diagnostics.length - 1; i >= 0; i--) {
      if (saysDivisionAgain(diagnostics[i]!, node, sourceFile)) diagnostics.splice(i, 1);
    }
  };
  for (const { division, info, read } of outer) {
    const { node } = division;
    dropRepeats(node);
    const edits = divisionEdits(info, read, division, sourceFile);
    const sentence = (
      edit: DivisionEdit | null,
      allowed?: readonly Scalar[],
    ): TsCompilerDiagnostic => {
      const d = makeDiagnostic(
        sourceFile,
        node,
        divisionSentence(info, read, node, edit, sourceFile, allowed),
        TS_CODES.TYPE_MISMATCH,
      );
      noteUse(d, read.node, sourceFile);
      return d;
    };
    let current = sentence(edits[0]!);
    diagnostics.push(current);
    const say = (edit: DivisionEdit | null, allowed?: readonly Scalar[]) =>
      (current = replace(current, sentence(edit, allowed)));
    batch.push({
      node,
      build: (cx) => {
        if (node.operatorToken.kind === SyntaxKind.SlashEqualsToken) {
          const variable = carriedByNode.get(skipParenNodes(node.left))?.variable;
          const change =
            variable === undefined
              ? undefined
              : declarationChange(variable.name, node.left, variable.type);
          const decl = variable === undefined ? undefined : declarationOf(variable.name, node.left);
          const use =
            decl !== undefined && isVariableDeclaration(decl) && decl.initializer !== undefined
              ? typesFromUse(decl.initializer, undefined, cx)
              : undefined;
          return {
            diagnostic: () => current,
            sets: [change, change],
            conflict: use?.conflict === true,
            name: () => undefined,
            generic: () => say(null, use?.allowed),
          };
        }
        if (division.asked !== undefined) {
          const second = edits.find((e, i) => i > 0 && e.change !== undefined) ?? edits[0]!;
          const { allowed } = typesFromUse(node, undefined, cx);
          return {
            diagnostic: () => current,
            sets: [edits[0]!.change, second.change],
            conflict: false,
            name: (set) => {
              if (set === 1) say(second);
            },
            generic: () => say(null, allowed),
          };
        }
        const { first, second, conflict, allowed } = typesFromUse(node, undefined, cx);
        const edit = (t: Scalar): DivisionEdit =>
          t === 'f32' ? edits[0]! : convertedEdit(node, t, sourceFile);
        return {
          diagnostic: () => current,
          sets: [edit(first).change, edit(second).change],
          conflict,
          name: (set) => {
            const t = set === 0 ? first : second;
            if (t !== 'f32') say(edit(t));
          },
          generic: () => say(null, allowed),
        };
      },
    });
  }
  const written = (writtenDivisionsOf.get(sourceFile) ?? []).filter(
    (w) =>
      !w.read && !zeroDivisions.has(w.node) && !outer.some((o) => holds(o.division.node, w.node)),
  );
  for (const w of written) {
    if (written.some((o) => o !== w && holds(o.node, w.node))) continue;
    const { node } = w;
    dropRepeats(node);
    const text = writtenText(node).replace(/\s+/g, ' ');
    const operator = node.operatorToken.getText(sourceFile);
    const assign = node.operatorToken.kind === SyntaxKind.SlashEqualsToken;
    const sentence = (
      edit: string | null,
      kind: string,
      allowed?: readonly Scalar[],
    ): TsCompilerDiagnostic =>
      makeDiagnostic(
        sourceFile,
        node,
        `"${w.subject}" is an integer ${divisionOrigin(w, hasNoWrittenResult)}, and no operand of "${text}" has a ` +
          `declared type, so the "${operator}" ${NO_DIVISION}. ` +
          (edit !== null
            ? `Write "${edit}" for the ${kind} division.`
            : assign
              ? `Declare "${w.subject}" with ${(allowed ?? ['i32', 'u32'])
                  .filter((t) => t !== 'f32')
                  .join(' or ')} to choose the division.`
              : genericDivisionRemedy(
                  w.subjects,
                  w.noEdit === true
                    ? []
                    : w.readings === true
                      ? heldWraps(node, allowed ?? ALL_SCALARS)
                      : allowed,
                  { node },
                )),
        TS_CODES.TYPE_MISMATCH,
      );
    const editIn = (t: Scalar): string =>
      t === 'f32' || w.peerEdit === undefined ? w.edit : w.peerEdit(t);
    const peer = w.peerEdit !== undefined ? w.peer : undefined;
    if (w.noEdit === true) {
      diagnostics.push(sentence(null, 'integer'));
      continue;
    }
    let current = sentence(editIn(peer ?? 'f32'), peer === undefined ? w.kind : 'integer');
    diagnostics.push(current);
    const say = (edit: string | null, kind = 'integer', allowed?: readonly Scalar[]) =>
      (current = replace(current, sentence(edit, kind, allowed)));
    batch.push({
      node,
      ...(peer !== undefined ? { peer } : {}),
      build: (cx) => {
        if (assign) {
          const declared = /: (i32|u32) =/.exec(w.edit)?.[1] as Scalar | undefined;
          const name = node.left.getText(sourceFile);
          const decl = declarationOf(name, node.left);
          if (
            declared === undefined ||
            decl === undefined ||
            !isVariableDeclaration(decl) ||
            decl.initializer === undefined
          ) {
            return {
              diagnostic: () => current,
              sets: [undefined, undefined],
              conflict: true,
              name: () => undefined,
              generic: () => say(null),
            };
          }
          const use = typesFromUse(decl.initializer, undefined, cx);
          const asked = (t: Scalar): Scalar => (t === 'f32' ? declared : t);
          const editIn = (t: Scalar) => w.edit.replace(/: (i32|u32) =/, `: ${t} =`);
          return {
            diagnostic: () => current,
            sets: [
              declarationChange(name, node.left, asked(use.first)),
              declarationChange(name, node.left, asked(use.second)),
            ],
            conflict: use.conflict,
            name: (set) => {
              const t = asked(set === 0 ? use.first : use.second);
              if (t !== declared) say(editIn(t));
            },
            generic: () =>
              say(null, 'integer', use.allowed.some((t) => t !== 'f32') ? use.allowed : undefined),
          };
        }
        const { first, second, conflict, allowed } = typesFromUse(node, peer, cx);
        const change = (t: Scalar): SourceChange | undefined =>
          w.readings === true && readsNegativeAsWgsl(node)
            ? undefined
            : { start: node.getStart(sourceFile), end: node.getEnd(), text: editIn(t) };
        return {
          diagnostic: () => current,
          sets: [change(first), change(second)],
          conflict,
          name: (set) => {
            const t = set === 0 ? first : second;
            if (t !== (peer ?? 'f32')) say(editIn(t), t === 'f32' ? 'float' : 'integer');
          },
          generic: () => say(null, 'integer', allowed),
        };
      },
    });
  }
  const reads = quotientReadsOf.get(sourceFile) ?? [];
  if (reads.length > 0 && diagnostics.some((d) => d.message.includes(NO_DIVISION))) {
    for (let i = diagnostics.length - 1; i >= 0; i--) {
      const d = diagnostics[i]!;
      if (
        (d.code === TS_CODES.TYPE_MISMATCH || d.code === TS_CODES.MATH_ARGUMENT) &&
        !d.message.includes(NO_DIVISION) &&
        reads.some((r) => {
          const start = r.getStart(sourceFile);
          return d.start <= start && d.start + d.length >= r.getEnd();
        })
      ) {
        diagnostics.splice(i, 1);
      }
    }
  }
  for (const r of checkedRefusalsOf.get(sourceFile) ?? []) {
    const d = r.current();
    if (d === undefined || !diagnostics.includes(d)) continue;
    if (outer.some((o) => holds(o.division.node, r.node) || holds(r.node, o.division.node))) {
      diagnostics.splice(diagnostics.indexOf(d), 1);
      continue;
    }
    const peer = r.peer() as Scalar | undefined;
    batch.push({
      node: r.node,
      ...(peer !== undefined ? { peer } : {}),
      build: (cx) => {
        const { first, second, conflict, allowed } = typesFromUse(r.node, peer, cx);
        const change = (t: Scalar): SourceChange => ({
          start: r.node.getStart(sourceFile),
          end: r.node.getEnd(),
          text: r.edit(t),
        });
        return {
          diagnostic: r.current,
          sets: [change(first), change(second)],
          conflict,
          name: (set) => {
            const t = set === 0 ? first : second;
            if (t !== (peer ?? 'f32')) r.restate(r.edit(t));
          },
          generic: () => r.restate(null, allowed),
        };
      },
    });
  }
  for (const r of readingsRefusalsOf.get(sourceFile) ?? []) {
    if (!diagnostics.includes(r.diagnostic)) continue;
    batch.push({
      node: r.node,
      build: (cx) => {
        let first: 'u32' | 'i32' = 'u32';
        let second: 'u32' | 'i32' = 'i32';
        if (r.peer === 'u32') second = 'u32';
        else if (r.peer === 'i32') [first, second] = ['i32', 'i32'];
        else if (r.operator === 'f32()') [first, second] = ['i32', 'u32'];
        else {
          const use = typesFromUse(r.operation, undefined, cx);
          if (use.first === 'i32' || use.first === 'f32') [first, second] = ['i32', 'u32'];
        }
        const text = skipParenNodes(r.node).getText(sourceFile);
        const constant = untypedConstant(r.node);
        const declared = r.target || constant !== undefined;
        const elsewhere =
          constant !== undefined && programFileOf(constant) !== programFileOf(r.node);
        const wgslAbs = absOfI32Minimum(r, readingsFrom(r.node), READS);
        const change = (t: 'u32' | 'i32'): SourceChange | undefined =>
          elsewhere ||
          r.readings.noEdit === true ||
          (wgslAbs && (t === 'i32' || r.operator === 'f32()'))
            ? undefined
            : declared
              ? declarationChange(text, r.node, t)
              : { start: r.node.getStart(sourceFile), end: r.node.getEnd(), text: `${t}(${text})` };
        const say = (type: 'u32' | 'i32' | null | 'none') => {
          const next = makeDiagnostic(
            sourceFile,
            r.node,
            type === 'none' || (type === null && elsewhere)
              ? readingsSentenceOf(r, '').trimEnd()
              : readingsSentenceOf(r, readingsRemedy(declared ? { ...r, target: true } : r, type)),
            TS_CODES.TYPE_MISMATCH,
          );
          const i = diagnostics.indexOf(r.diagnostic);
          if (i >= 0) diagnostics[i] = next;
          r.diagnostic = next;
        };
        return {
          diagnostic: () => r.diagnostic,
          sets: [change(first), change(second)],
          conflict: false,
          name: (set) => {
            const t = set === 0 ? first : second;
            if (t !== 'u32' || declared) say(t);
          },
          generic: () =>
            say(r.readings.noEdit === true || (first === 'i32' && wgslAbs) ? 'none' : null),
          bare: () => say('none'),
        };
      },
    });
  }
  for (let i = 0; i < diagnostics.length; i++) {
    const d = diagnostics[i]!;
    if (d.category !== 'error' || d.start === undefined || !FLOAT_MISMATCH.test(d.message))
      continue;
    if (d.code !== TS_CODES.TYPE_MISMATCH && d.code !== TS_CODES.MATH_ARGUMENT) continue;
    const at = nodeSpanning(sourceFile, d.start, d.start + d.length);
    if (at === undefined || programFileOf(at) !== 0) continue;
    const trees = floatPositionOperands(at, d.message).filter(isTreeOperand);
    if (trees.length !== 1) continue;
    const tree = skipParenNodes(trees[0]!);
    const text = writtenText(tree).replace(/\s+/g, ' ');
    const said = `"${text}" is an integer by its bit operator, and this position takes an f32.`;
    let current: TsCompilerDiagnostic = {
      ...d,
      message: `${said} Write "f32(${text})" for the float value.`,
    };
    diagnostics[i] = current;
    const restate = (message: string): void => {
      const next = { ...current, message };
      const j = diagnostics.indexOf(current);
      if (j >= 0) diagnostics[j] = next;
      current = next;
    };
    const change: SourceChange = {
      start: tree.getStart(sourceFile),
      end: tree.getEnd(),
      text: `f32(${text})`,
    };
    batch.push({
      node: tree,
      build: () => ({
        diagnostic: () => current,
        sets: [change, change],
        conflict: false,
        name: () => undefined,
        generic: () => restate(said),
        bare: () => restate(said),
      }),
    });
  }
  for (const d of diagnostics) {
    const named = SHIFT_EDIT.exec(d.message) ?? VALUE_EDIT.exec(d.message);
    if (d.category !== 'error' || named === null || d.start === undefined) continue;
    let current = d;
    const edit = named.groups!['edit']!;
    const restate = (message: string): void => {
      const next = { ...current, message };
      const i = diagnostics.indexOf(current);
      if (i >= 0) diagnostics[i] = next;
      current = next;
    };
    const bare = (): void => restate(d.message.slice(0, named.index).trimEnd());
    const change: SourceChange | undefined =
      programFileOf(nodeAtOffset(sourceFile, d.start) ?? sourceFile) === 0
        ? { start: d.start, end: d.start + d.length, text: edit }
        : undefined;
    batch.push({
      node: nodeAtOffset(sourceFile, d.start) ?? sourceFile,
      build: () => ({
        diagnostic: () => current,
        sets: [change, change],
        conflict: false,
        name: () => undefined,
        generic: bare,
        bare,
      }),
    });
  }
  if (check !== undefined && !compilingCheckedEdit() && batch.length > 0) {
    const cx: FlowContext = {
      sourceFile,
      refused: new Set(batch.map((b) => b.node)),
      tainted: new Map(),
      reached: [],
    };
    const own = batch.filter((b) => programFileOf(b.node) === 0);
    const items = own.map((b) => b.build(cx));
    checkModuleEdits(
      sourceFile,
      diagnostics,
      items,
      cx.reached.map((n) => regionOf(n, sourceFile)),
      projectedSpans.get(sourceFile) ?? [],
      check,
    );
  }
}

type Scalar = 'f32' | 'i32' | 'u32';

const SHIFT_EDIT = / Write "(?<edit>u32\([^"]*\) >> [^"]*)" for the u32 shift\.$/;
const VALUE_EDIT =
  / Write the (?:u32|i32) with the same bits, (?<edit>0x[0-9a-f]+|-?\d+)(?:, or declare a u32)?\.$/;

const FLOAT_MISMATCH =
  /(?:cannot \S+ (?:i32|u32) and f32|cannot \S+ f32 and (?:i32|u32)|cannot let\/const \S+ f32 and (?:i32|u32)|return type mismatch: declared f32, got (?:i32|u32)|Vector constructor element type mismatch: expected f32|takes an f32[^;]*; got (?:i32|u32)|the first is (?:i32|u32), this one f32|the first is f32, this one (?:i32|u32)|Argument \d+ of "[^"]+" type mismatch|(?:Ternary|select) arm type mismatch: (?:(?:i32|u32) vs f32|f32 vs (?:i32|u32)))/;

function isTreeOperand(e: Expression): boolean {
  const n = skipParenNodes(e);
  if (writtenBitTree(n) || kindlessSource(n)) return true;
  if (!isIdentifier(n)) return false;
  const d = declarationOf(n.text, n);
  return (
    d !== undefined &&
    isVariableDeclaration(d) &&
    writtenTypeText(d, n.getSourceFile()) === undefined &&
    d.initializer !== undefined &&
    !reassignedAnywhere(d) &&
    (writtenBitTree(d.initializer) || constantBitRoot(d.initializer))
  );
}

function constantBitRoot(e: Expression): boolean {
  const n = skipParenNodes(e);
  if (isPrefixUnaryExpression(n)) {
    return n.operator === SyntaxKind.TildeToken && constNumber(n.operand) !== undefined;
  }
  if (!isBinaryExpression(n)) return false;
  const k = n.operatorToken.kind;
  return BITWISE.has(k) && constNumber(n) !== undefined;
}

function scalarOfType(t: ShaderType | undefined): Scalar | undefined {
  if (t === undefined) return undefined;
  const s = t.kind === 'scalar' ? t.scalar : t.kind === 'vec' ? t.elem : undefined;
  return s === 'f32' || s === 'i32' || s === 'u32' ? s : undefined;
}

function propertyScalar(sourceFile: SourceFile, name: string): Scalar | undefined {
  let found: Scalar | undefined;
  for (const id of identifiersNamed(sourceFile, name)) {
    const d = id.parent;
    if (!(isPropertyDeclaration(d) || isPropertySignatureDeclaration(d)) || d.name !== id) continue;
    const written = writtenTypeText(d, sourceFile);
    const s = written === undefined ? undefined : scalarOfTypeText(written);
    if (s === undefined || (found !== undefined && found !== s)) return undefined;
    found = s;
  }
  return found;
}

const ARITHMETIC = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

const SHIFTS = new Set([
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  SyntaxKind.LessThanLessThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken,
]);

interface FlowContext {
  readonly sourceFile: SourceFile;
  readonly refused: ReadonlySet<Node>;
  readonly tainted: Map<Node, boolean>;
  readonly reached: Node[];
}

function holdsRefused(e: Node, cx: FlowContext): boolean {
  let found = false;
  const visit = (k: Node): void => {
    if (found) return;
    if (cx.refused.has(k)) {
      found = true;
      return;
    }
    if (isIdentifier(k)) {
      const d = declarationOf(k.text, k);
      if (
        d !== undefined &&
        isVariableDeclaration(d) &&
        writtenTypeText(d, cx.sourceFile) === undefined &&
        d.initializer !== undefined
      ) {
        let t = cx.tainted.get(d);
        if (t === undefined) {
          cx.tainted.set(d, false);
          t = holdsRefused(d.initializer, cx);
          cx.tainted.set(d, t);
        }
        if (t) found = true;
      }
      return;
    }
    k.forEachChild(visit);
  };
  visit(e);
  return found;
}

function peerScalar(e: Expression, cx: FlowContext, depth = 0): Scalar | undefined {
  if (depth > 64) return undefined;
  if (isParenthesizedExpression(e)) return peerScalar(e.expression, cx, depth + 1);
  if (isNumericLiteral(e)) return /[.eE]/.test(e.text) ? 'f32' : undefined;
  if (isIdentifier(e)) {
    const d = declarationOf(e.text, e);
    const written = d === undefined ? undefined : writtenTypeText(d, cx.sourceFile);
    if (written !== undefined) return scalarOfTypeText(written);
  }
  if (holdsRefused(e, cx)) return undefined;
  const lowered = scalarOfType(loweredTypeOf(cx.sourceFile, e));
  if (lowered !== undefined) return lowered;
  if (isIdentifier(e)) {
    const d = declarationOf(e.text, e);
    if (d !== undefined && isVariableDeclaration(d) && d.initializer !== undefined) {
      return peerScalar(d.initializer, cx, depth + 1);
    }
    return undefined;
  }
  if (isCallExpression(e) && isIdentifier(e.expression)) {
    const callee = e.expression.text;
    const own = scalarOfTypeText(callee);
    if (own !== undefined) return own;
    const f = functionNamed(cx.sourceFile, callee);
    const result = f === undefined ? undefined : writtenResultText(f, cx.sourceFile);
    return result === undefined ? undefined : scalarOfTypeText(result);
  }
  if (isNewExpression(e) && isIdentifier(e.expression)) {
    return scalarOfTypeText(e.expression.text);
  }
  if (isPropertyAccessExpression(e)) {
    if (/^[xyzwrgba]{1,4}$/.test(e.name.text)) return peerScalar(e.expression, cx, depth + 1);
    return propertyScalar(cx.sourceFile, e.name.text);
  }
  if (isElementAccessExpression(e)) return peerScalar(e.expression, cx, depth + 1);
  if (isPrefixUnaryExpression(e)) return peerScalar(e.operand, cx, depth + 1);
  if (
    isBinaryExpression(e) &&
    (ARITHMETIC.has(e.operatorToken.kind) || BITWISE.has(e.operatorToken.kind))
  ) {
    return peerScalar(e.left, cx, depth + 1) ?? peerScalar(e.right, cx, depth + 1);
  }
  return undefined;
}

type Asked = Scalar | 'int' | 'opaque';

function flowScalars(
  e: Expression,
  cx: FlowContext,
  out: Set<Asked>,
  seen: Set<Node>,
  depth = 0,
): void {
  if (depth > 256) return void out.add('opaque');
  let n: Expression = e;
  while (isParenthesizedExpression(n.parent)) n = n.parent;
  const p = n.parent;
  cx.reached.push(p);
  const add = (s: Asked | undefined) => {
    if (s !== undefined) out.add(s);
  };
  const on = (next: Expression) => flowScalars(next, cx, out, seen, depth + 1);
  if (isVariableDeclaration(p) && p.initializer === n) {
    const declared = writtenTypeText(p, cx.sourceFile);
    if (declared !== undefined) return add(scalarOfTypeText(declared));
    if (!isIdentifier(p.name) || seen.has(p)) return;
    seen.add(p);
    if (exportedConstant(p)) return add('f32');
    const name = p.name.text;
    for (const k of identifiersNamed(cx.sourceFile, name)) {
      if (k.pos < p.end) continue;
      const parent = k.parent;
      const named =
        (isPropertyAccessExpression(parent) && parent.name === k) ||
        (isVariableDeclaration(parent) && parent.name === k) ||
        isParameterDeclaration(parent) ||
        (isPropertyAssignment(parent) && parent.name === k);
      if (!named && declarationOf(name, k) === p) on(k);
    }
    return;
  }
  if (isReturnStatement(p)) {
    let f: Node = p;
    while (!isFunctionLike(f) && f.parent !== undefined) f = f.parent;
    if (!isFunctionLike(f)) return add('opaque');
    const result = writtenResultText(f, cx.sourceFile);
    if (result !== undefined) return add(scalarOfTypeText(result));
    if (f.typeParameters !== undefined && f.typeParameters.length > 0) return add('opaque');
    if (exportedFunction(f, cx.sourceFile)) return add('f32');
    if (!isFunctionDeclaration(f) || f.name === undefined) return add('opaque');
    if (seen.has(f)) return;
    seen.add(f);
    for (const id of identifiersNamed(cx.sourceFile, f.name.text)) {
      if (!isCallExpression(id.parent) || id.parent.expression !== id) continue;
      if (programFileOf(id) !== programFileOf(f)) add('f32');
      else on(id.parent);
    }
    return;
  }
  if (isArrowFunction(p) && p.body === n) return add('opaque');
  if (isCallExpression(p) && p.expression !== n && isIdentifier(p.expression)) {
    const callee = p.expression.text;
    const index = p.arguments.indexOf(n);
    if (callee === 'f32' || callee === 'i32' || callee === 'u32') return;
    const vector = scalarOfTypeText(callee);
    if (vector !== undefined) return add(vector);
    const f = functionNamed(cx.sourceFile, callee);
    if (f !== undefined) {
      const param = f.parameters[index];
      const declared = param === undefined ? undefined : writtenTypeText(param, cx.sourceFile);
      return add((declared !== undefined ? scalarOfTypeText(declared) : undefined) ?? 'opaque');
    }
    if (callee === 'select' && index === 2) return;
    const peers = callee === 'select' ? p.arguments.slice(0, 2) : p.arguments;
    for (const a of peers) if (a !== n) add(peerScalar(a, cx));
    return on(p);
  }
  if (isBinaryExpression(p)) {
    const op = p.operatorToken.kind;
    if (
      op === SyntaxKind.EqualsToken ||
      (op >= SyntaxKind.FirstCompoundAssignment && op <= SyntaxKind.LastCompoundAssignment)
    ) {
      if (p.right === n) add(SHIFTS.has(op) ? 'int' : peerScalar(p.left, cx));
      return;
    }
    const other = p.left === n ? p.right : p.left;
    const peer = peerScalar(other, cx);
    if (BITWISE.has(op)) {
      if (SHIFTS.has(op) && p.right === n) return add('int');
      add(peer ?? 'int');
      return on(p);
    }
    if (peer !== undefined) return add(peer);
    if (ARITHMETIC.has(op)) return on(p);
    return;
  }
  if (isElementAccessExpression(p) && p.argumentExpression === n) return add('int');
  if (isPropertyAssignment(p) && p.initializer === n && isIdentifier(p.name)) {
    return add(propertyScalar(cx.sourceFile, p.name.text) ?? 'opaque');
  }
  if (isPrefixUnaryExpression(p)) {
    if (p.operator === SyntaxKind.TildeToken) add('int');
    return on(p);
  }
  if (isConditionalExpression(p) && p.condition !== n) {
    add(peerScalar(p.whenTrue === n ? p.whenFalse : p.whenTrue, cx));
    return on(p);
  }
}

function typesFromUse(
  node: Node,
  peer: Scalar | undefined,
  cx: FlowContext,
): { first: Scalar; second: Scalar; conflict: boolean; allowed: readonly Scalar[] } {
  if (peer !== undefined) {
    cx.reached.push(node);
    return { first: peer, second: peer, conflict: false, allowed: [peer] };
  }
  const asked = new Set<Asked>();
  flowScalars(node as Expression, cx, asked, new Set());
  const types = [...asked].filter((t): t is Scalar => t !== 'int' && t !== 'opaque');
  const integer = asked.has('int');
  const conflict = asked.has('opaque') || types.length > 1 || (types[0] === 'f32' && integer);
  const first: Scalar = types[0] ?? (integer ? 'i32' : 'f32');
  const second: Scalar =
    types.length > 0 ? first : integer ? 'u32' : asked.size === 0 ? 'i32' : first;
  const allowed: Scalar[] =
    asked.has('opaque') || asked.size === 0
      ? [...ALL_SCALARS]
      : ALL_SCALARS.filter((t) => types.includes(t) || (integer && t !== 'f32'));
  return { first, second, conflict, allowed };
}

const ALL_SCALARS: readonly Scalar[] = ['i32', 'u32', 'f32'];

export const NO_WRAP_REMEDY = "Declare the type of the division's operands to choose it.";

const constNumber = (node: Expression): number | undefined =>
  constantValue(node, (id) => untypedConstant(id)?.initializer);

function containsTree(node: Node): boolean {
  if (isExpression(node) && (writtenBitTree(node) || kindlessSource(node))) return true;
  return node.forEachChild((c) => (containsTree(c) ? true : undefined)) === true;
}

export function wrapsCannotChoose(
  at: Expression,
  allowed: readonly string[],
  constant = false,
): boolean {
  const offers = (t: string) => allowed.some((a) => a === t || (t === 'f32' && a === 'f32(i32'));
  if (allowed.length === 0) return true;
  let node: Expression = at;
  let negated = false;
  while (
    isParenthesizedExpression(node) ||
    (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken)
  ) {
    if (isPrefixUnaryExpression(node)) {
      negated = true;
      node = node.operand;
    } else node = node.expression;
  }
  if (!isBinaryExpression(node)) return false;
  if (negated && offers('u32')) return true;
  const outward = (n: Node): Node => {
    let u = n;
    while (isParenthesizedExpression(u.parent)) u = u.parent;
    return u;
  };
  let use = outward(at);
  let p = use.parent;
  if (isPrefixUnaryExpression(p) && p.operator === SyntaxKind.MinusToken) {
    if (offers('u32')) return true;
    use = outward(p);
    p = use.parent;
  }
  const bits = [
    SyntaxKind.BarToken,
    SyntaxKind.AmpersandToken,
    SyntaxKind.CaretToken,
    SyntaxKind.LessThanLessThanToken,
    SyntaxKind.GreaterThanGreaterThanToken,
    SyntaxKind.BarEqualsToken,
    SyntaxKind.AmpersandEqualsToken,
    SyntaxKind.CaretEqualsToken,
  ];
  if (
    offers('f32') &&
    ((isBinaryExpression(p) && bits.includes(p.operatorToken.kind)) ||
      (isPrefixUnaryExpression(p) && p.operator === SyntaxKind.TildeToken))
  ) {
    return true;
  }
  if (
    (offers('i32') || offers('u32')) &&
    isBinaryExpression(p) &&
    p.right === use &&
    [
      SyntaxKind.SlashToken,
      SyntaxKind.PercentToken,
      SyntaxKind.SlashEqualsToken,
      SyntaxKind.PercentEqualsToken,
    ].includes(p.operatorToken.kind)
  ) {
    const a = constNumber(node.left);
    const b = constNumber(node.right);
    if (a !== undefined && b !== undefined && b !== 0 && Math.trunc(a / b) === 0) return true;
  }
  if (!constant) return false;
  const divisor = skipParenNodes(node.right);
  const readsConstant = (x: Node): boolean =>
    (isIdentifier(x) && untypedConstant(x) !== undefined) ||
    x.forEachChild((c) => (readsConstant(c) ? true : undefined)) === true;
  return !isIdentifier(divisor) && containsTree(divisor) && readsConstant(divisor);
}

export function genericDivisionRemedy(
  subjects: readonly string[],
  allowed: readonly string[] = ALL_SCALARS,
  division?: { readonly node: Expression; readonly constant?: boolean },
): string {
  if (division !== undefined && wrapsCannotChoose(division.node, allowed, division.constant)) {
    return NO_WRAP_REMEDY;
  }
  const forms = allowed.map((t) => (t === 'f32(i32' ? 'f32(i32(…))' : `${t}(…)`));
  const list =
    forms.length <= 1 ? (forms[0] ?? '') : `${forms.slice(0, -1).join(', ')} or ${forms.at(-1)!}`;
  return `Write ${list} around ${wrapList(subjects)} to choose the division.`;
}

function declarationChange(name: string, at: Node, type: string): SourceChange | undefined {
  let d: VariableDeclaration | PropertyDeclaration | undefined;
  const local = declarationOf(name, at);
  if (local !== undefined && isVariableDeclaration(local)) d = local;
  else if (local === undefined) {
    const fields = identifiersNamed(at.getSourceFile(), name)
      .map((id) => id.parent)
      .filter(
        (p): p is PropertyDeclaration =>
          isPropertyDeclaration(p) &&
          p.name.kind === SyntaxKind.Identifier &&
          (p.name as Identifier).text === name,
      );
    if (fields.length === 1) d = fields[0];
  }
  if (d === undefined) return undefined;
  return { start: d.name.getEnd(), end: d.type?.getEnd() ?? d.name.getEnd(), text: `: ${type}` };
}

export function twoReadingsOf(node: Expression, single = false): TwoReadings | undefined {
  const xs = readingsFrom(node);
  const proven = xs.find((x) => provenDiffering(x) && x.signed !== true && !x.reassigned);
  if (proven !== undefined && (!single || xs.length === 1))
    return { u32: proven.u32, ts: proven.ts };
  const unproven = xs.some((x) => x.unproven || provenDiffering(x));
  return unproven ? { u32: NaN, ts: NaN, unproven: true } : undefined;
}

export interface TwoReadings {
  readonly u32: number;
  readonly ts: number;
  readonly unproven?: boolean;
  readonly noEdit?: boolean;
}

export function besideI32Readings(arg: Expression, callee: string): TwoReadings | undefined {
  const own = twoReadingsOf(arg);
  if (own?.unproven === true || callee !== 'abs') return own?.unproven === true ? own : undefined;
  return provesI32Minimum(arg, READS)
    ? { u32: NaN, ts: NaN, unproven: true, noEdit: true }
    : undefined;
}

const READS = { readingsFrom, constNumber, declarationOf, writtenTypeText, reassignedAnywhere };

export function assignedReadings(
  node: Expression,
  depth = 0,
): { readonly u32: number; readonly ts: number } | undefined {
  const direct = twoReadingsOf(node);
  if (direct !== undefined || depth > 16) return direct;
  const n = skipParenNodes(node);
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    const carries =
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken ||
      k === SyntaxKind.BarToken ||
      k === SyntaxKind.AmpersandToken ||
      k === SyntaxKind.CaretToken ||
      k === SyntaxKind.LessThanLessThanToken;
    return carries
      ? (assignedReadings(n.left, depth + 1) ?? assignedReadings(n.right, depth + 1))
      : undefined;
  }
  if (
    isPrefixUnaryExpression(n) &&
    (n.operator === SyntaxKind.MinusToken || n.operator === SyntaxKind.TildeToken)
  ) {
    return assignedReadings(n.operand, depth + 1);
  }
  if (isConditionalExpression(n)) {
    return assignedReadings(n.whenTrue, depth + 1) ?? assignedReadings(n.whenFalse, depth + 1);
  }
  if (
    isCallExpression(n) &&
    isIdentifier(n.expression) &&
    n.expression.text === 'select' &&
    n.arguments.length === 3
  ) {
    return (
      assignedReadings(n.arguments[0]!, depth + 1) ?? assignedReadings(n.arguments[1]!, depth + 1)
    );
  }
  return undefined;
}

const constantOf = (id: Identifier): readonly [Expression, boolean] | undefined => {
  const d = declarationOf(id.text, id);
  if (d === undefined || !isVariableDeclaration(d) || !(d.parent.flags & NodeFlags.Const))
    return undefined;
  return d.initializer && [d.initializer, writtenTypeText(d, id.getSourceFile()) !== undefined];
};

function untypedConstant(node: Expression): VariableDeclaration | undefined {
  const n = skipParenNodes(node);
  if (!isIdentifier(n)) return undefined;
  const d = declarationOf(n.text, n);
  if (d === undefined || !isVariableDeclaration(d)) return undefined;
  const list = d.parent;
  return isVariableDeclarationList(list) &&
    (list.flags & NodeFlags.Const) !== 0 &&
    writtenTypeText(d, n.getSourceFile()) === undefined
    ? d
    : undefined;
}

export function declaredWithoutType(id: Identifier): boolean {
  const d = declarationOf(id.text, id);
  return (
    d !== undefined &&
    isVariableDeclaration(d) &&
    writtenTypeText(d, id.getSourceFile()) === undefined
  );
}

function typedNode(node: Expression): boolean {
  const n = skipParenNodes(node);
  if (isCallExpression(n) && isIdentifier(n.expression)) {
    return /^(i32|u32|f32|vec[234][iuf]?)$/.test(n.expression.text);
  }
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return d !== undefined && writtenTypeText(d, n.getSourceFile()) !== undefined;
  }
  return false;
}

function walkDeclarationOf(name: string, at: Node): WalkDeclaration | undefined {
  const inName = (d: VariableDeclaration | ParameterDeclaration): WalkDeclaration | undefined => {
    if (isIdentifier(d.name)) return d.name.text === name ? d : undefined;
    const find = (p: BindingName): BindingElement | undefined => {
      if (isIdentifier(p)) return undefined;
      for (const e of p.elements) {
        if (isOmittedExpression(e)) continue;
        if (isIdentifier(e.name)) {
          if (e.name.text === name) return e;
        } else {
          const inner = find(e.name);
          if (inner !== undefined) return inner;
        }
      }
      return undefined;
    };
    return find(d.name);
  };
  const fromList = (list: Node | undefined): WalkDeclaration | undefined => {
    if (list === undefined || !isVariableDeclarationList(list)) return undefined;
    for (const d of list.declarations) {
      const found = inName(d);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (isFunctionLike(n)) {
      for (const p of n.parameters) {
        const found = inName(p);
        if (found !== undefined) return found;
      }
    }
    if (isBlock(n) || isSourceFile(n) || isModuleBlock(n) || isCaseOrDefaultClause(n)) {
      for (const st of n.statements) {
        const d = isVariableStatement(st) ? fromList(st.declarationList) : undefined;
        if (d !== undefined) return d;
      }
    }
    if (isForStatement(n) || isForOfStatement(n) || isForInStatement(n)) {
      const d = fromList(n.initializer);
      if (d !== undefined) return d;
    }
    if (isCatchClause(n) && n.variableDeclaration !== undefined) {
      const d = inName(n.variableDeclaration);
      if (d !== undefined) return d;
    }
  }
  return undefined;
}

type WalkDeclaration = ParameterDeclaration | VariableDeclaration | BindingElement;

interface FileNames {
  readonly accessors: Set<string>;
  readonly members: Set<string>;
  readonly typed: Set<string>;
}
const fileNamesOf = new WeakMap<SourceFile, FileNames>();
function fileNames(sourceFile: SourceFile): FileNames {
  let names = fileNamesOf.get(sourceFile);
  if (names !== undefined) return names;
  names = { accessors: new Set(), members: new Set(), typed: new Set() };
  const visit = (n: Node): void => {
    if ((isGetAccessorDeclaration(n) || isSetAccessorDeclaration(n)) && isIdentifier(n.name)) {
      names!.accessors.add(n.name.text);
    } else if (
      (isPropertyDeclaration(n) || isPropertySignatureDeclaration(n) || isMethodDeclaration(n)) &&
      isIdentifier(n.name)
    ) {
      names!.members.add(n.name.text);
      if (!isMethodDeclaration(n) && fieldTypeWritten(n, sourceFile)) {
        names!.typed.add(n.name.text);
      }
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  fileNamesOf.set(sourceFile, names);
  return names;
}

type MemberDecl =
  | PropertyDeclaration
  | PropertySignatureDeclaration
  | GetAccessorDeclaration
  | SetAccessorDeclaration
  | MethodDeclaration
  | MethodSignatureDeclaration
  | ParameterDeclaration;

type MemberOwner =
  { readonly cls: ClassLikeDeclaration | InterfaceDeclaration; readonly static: boolean } | 'value';

interface FileClasses {
  readonly subclasses: Map<Node, ClassLikeDeclaration[]>;
}
const fileClassesOf = new WeakMap<SourceFile, FileClasses>();
function fileClasses(sourceFile: SourceFile): FileClasses {
  let found = fileClassesOf.get(sourceFile);
  if (found !== undefined) return found;
  const classes: FileClasses = { subclasses: new Map() };
  const all: ClassLikeDeclaration[] = [];
  const visit = (n: Node): void => {
    if (isClassDeclaration(n) || isClassExpression(n)) all.push(n);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  for (const c of all) {
    const base = baseClassOf(c);
    if (base === undefined) continue;
    const list = classes.subclasses.get(base);
    if (list === undefined) classes.subclasses.set(base, [c]);
    else list.push(c);
  }
  fileClassesOf.set(sourceFile, classes);
  found = classes;
  return found;
}

function nameAt(name: string, at: Node, space: 'type' | 'value'): Node | null | undefined {
  const binds = (d: Node): boolean =>
    space === 'type'
      ? isClassDeclaration(d) ||
        isInterfaceDeclaration(d) ||
        isTypeAliasDeclaration(d) ||
        isEnumDeclaration(d) ||
        isModuleDeclaration(d)
      : isClassDeclaration(d) ||
        isFunctionDeclaration(d) ||
        isEnumDeclaration(d) ||
        isModuleDeclaration(d);
  const named = (d: Node): boolean => {
    const n = (d as { readonly name?: Node }).name;
    return n !== undefined && isIdentifier(n) && n.text === name;
  };
  const bindsIn = (b: BindingName): boolean =>
    isIdentifier(b)
      ? b.text === name
      : b.elements.some((e) => !isOmittedExpression(e) && bindsIn(e.name));
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (space === 'type') {
      const params = (n as { readonly typeParameters?: NodeArray<TypeParameterDeclaration> })
        .typeParameters;
      const tp = params?.find((p) => p.name.text === name);
      if (tp !== undefined) return tp;
    } else {
      if (isFunctionLike(n)) {
        for (const p of n.parameters) {
          if (bindsIn(p.name)) return p;
        }
      }
      if (isForStatement(n) || isForOfStatement(n) || isForInStatement(n)) {
        const list = n.initializer;
        if (list !== undefined && isVariableDeclarationList(list)) {
          const d = list.declarations.find((x) => bindsIn(x.name));
          if (d !== undefined) return d;
        }
      }
      if (isCatchClause(n) && n.variableDeclaration !== undefined) {
        if (bindsIn(n.variableDeclaration.name)) return n.variableDeclaration;
      }
    }
    if (isClassExpression(n) && named(n)) return n;
    if (isBlock(n) || isSourceFile(n) || isModuleBlock(n) || isCaseOrDefaultClause(n)) {
      const found: Node[] = [];
      for (const st of n.statements) {
        if (binds(st) && named(st)) found.push(st);
        if (space === 'value' && isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) {
            if (bindsIn(d.name)) found.push(d);
          }
        }
        if (isImportDeclaration(st)) found.push(st);
      }
      const own = found.filter((d) => !isImportDeclaration(d));
      if (own.length > 1) return null;
      if (own.length === 1) return own[0];
      if (found.length > 0) return null;
    }
  }
  return undefined;
}

function classAt(name: string, at: Node): ClassLikeDeclaration | undefined {
  const d = nameAt(name, at, 'value');
  return d !== null && d !== undefined && (isClassDeclaration(d) || isClassExpression(d))
    ? d
    : undefined;
}

function baseClassOf(c: ClassLikeDeclaration): ClassLikeDeclaration | undefined {
  const e = c.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types[0];
  if (e === undefined || !isIdentifier(e.expression)) return undefined;
  return classAt(e.expression.text, e.expression);
}

const VALUE_TYPE = /^(f32|f16|f64|i32|u32|bool|vec[234][fiuh]?|mat[234](x[234])?[fh]?|array)$/;

function ownerOfType(
  type: TypeNode | undefined,
  sourceFile: SourceFile,
  depth = 0,
): MemberOwner | undefined {
  if (
    depth > 8 ||
    type === undefined ||
    !isTypeReferenceNode(type) ||
    !isIdentifier(type.typeName)
  ) {
    return undefined;
  }
  const name = type.typeName.text;
  const d = nameAt(name, type, 'type');
  if (d === null) return undefined;
  if (d === undefined) return VALUE_TYPE.test(name) ? 'value' : undefined;
  if (isClassDeclaration(d) || isClassExpression(d) || isInterfaceDeclaration(d)) {
    return { cls: d, static: false };
  }
  if (isTypeParameterDeclaration(d)) return undefined;
  if (isTypeAliasDeclaration(d)) return ownerOfType(d.type, sourceFile, depth + 1);
  return undefined;
}

function isStaticMember(m: Node): boolean {
  return (
    canHaveModifiers(m) && (m.getModifiers() ?? []).some((k) => k.kind === SyntaxKind.StaticKeyword)
  );
}

function memberIn(
  owner: Exclude<MemberOwner, 'value'>,
  name: string,
  sourceFile: SourceFile,
): MemberDecl | undefined {
  const classes = fileClasses(sourceFile);
  const declares = (c: ClassLikeDeclaration | InterfaceDeclaration): MemberDecl[] => {
    const out: MemberDecl[] = [];
    for (const m of c.members as NodeArray<ClassElement | TypeElement>) {
      if (isConstructorDeclaration(m)) {
        if (owner.static) continue;
        for (const p of m.parameters) {
          if (
            isIdentifier(p.name) &&
            p.name.text === name &&
            isParameterPropertyDeclaration(p, m) &&
            writtenTypeText(p, sourceFile) !== undefined
          ) {
            out.push(p);
          }
        }
        continue;
      }
      if (m.name === undefined || !isIdentifier(m.name) || m.name.text !== name) continue;
      if (isStaticMember(m) !== owner.static) continue;
      if (
        isPropertyDeclaration(m) ||
        isPropertySignatureDeclaration(m) ||
        isGetAccessorDeclaration(m) ||
        isSetAccessorDeclaration(m) ||
        isMethodDeclaration(m) ||
        isMethodSignatureDeclaration(m)
      ) {
        out.push(m);
      }
    }
    return out;
  };
  const overridden = (c: Node, depth: number): boolean =>
    depth < 32 &&
    (classes.subclasses.get(c) ?? []).some(
      (s) => declares(s).length > 0 || overridden(s, depth + 1),
    );
  let c: ClassLikeDeclaration | InterfaceDeclaration | undefined = owner.cls;
  for (let depth = 0; c !== undefined && depth < 32; depth++) {
    const found = declares(c);
    if (found.length > 0) {
      if (overridden(c, 0)) return undefined;
      return found.find((m) => !isSetAccessorDeclaration(m)) ?? found[0];
    }
    if (isInterfaceDeclaration(c)) return undefined;
    c = baseClassOf(c);
  }
  return undefined;
}

function ownerOfExpr(e: Expression, sourceFile: SourceFile, depth = 0): MemberOwner | undefined {
  const memo = readingMemo(sourceFile).owners;
  const n = skipParenNodes(e);
  if (memo.has(n)) return memo.get(n) ?? undefined;
  if (depth > 16) return undefined;
  memo.set(n, null);
  const owner = ownerAt(n, sourceFile, depth + 1);
  memo.set(n, owner ?? null);
  return owner;
}

function ownerAt(n: Expression, sourceFile: SourceFile, depth: number): MemberOwner | undefined {
  if (isAsExpression(n) || isTypeAssertion(n)) {
    return ownerOfType(n.type, sourceFile);
  }
  if (isNonNullExpression(n) || isSatisfiesExpression(n)) {
    return ownerOfExpr(n.expression, sourceFile, depth);
  }
  if (n.kind === SyntaxKind.ThisKeyword) {
    for (let p: Node | undefined = n.parent; p !== undefined; p = p.parent) {
      if (isArrowFunction(p)) continue;
      if (isFunctionDeclaration(p) || isFunctionExpression(p)) return undefined;
      if (isClassElement(p) && (isClassDeclaration(p.parent) || isClassExpression(p.parent))) {
        return { cls: p.parent, static: isStaticMember(p) };
      }
    }
    return undefined;
  }
  if (isNewExpression(n)) {
    if (!isIdentifier(n.expression)) return undefined;
    const cls = classAt(n.expression.text, n.expression);
    return cls !== undefined ? { cls, static: false } : undefined;
  }
  if (isIdentifier(n)) {
    const cls = classAt(n.text, n);
    if (cls !== undefined) return { cls, static: true };
    const d = declarationAt(n, sourceFile);
    if (d === undefined) return undefined;
    if (isBindingElement(d)) {
      const m = memberOfBinding(d, sourceFile);
      return m === undefined ? undefined : ownerOfMember(m, sourceFile, depth);
    }
    if (writtenTypeText(d, sourceFile) !== undefined) return ownerOfType(d.type, sourceFile);
    return isVariableDeclaration(d) && d.initializer !== undefined
      ? ownerOfExpr(d.initializer, sourceFile, depth)
      : undefined;
  }
  if (isPropertyAccessExpression(n)) {
    const m = memberOfAccess(n, sourceFile);
    if (m === 'value') return 'value';
    return m === undefined ? undefined : ownerOfMember(m, sourceFile, depth);
  }
  if (isCallExpression(n)) {
    if (isIdentifier(n.expression)) {
      if (VALUE_TYPE.test(n.expression.text) && calleeAt(n.expression.text, n) === undefined) {
        return 'value';
      }
      const f = calleeAt(n.expression.text, n);
      return f === undefined ? undefined : ownerOfResult(f, sourceFile, depth);
    }
    if (isPropertyAccessExpression(n.expression)) {
      const m = memberOfAccess(n.expression, sourceFile);
      return m !== undefined &&
        m !== 'value' &&
        (isMethodDeclaration(m) || isMethodSignatureDeclaration(m))
        ? ownerOfResult(m, sourceFile, depth)
        : undefined;
    }
  }
  return undefined;
}

function ownerOfResult(
  f: SignatureDeclaration,
  sourceFile: SourceFile,
  depth: number,
): MemberOwner | undefined {
  if (writtenResultText(f, sourceFile) !== undefined) {
    if ((f.typeParameters ?? []).length > 0) return undefined;
    return ownerOfType(f.type, sourceFile);
  }
  const body = (f as { body?: ConciseBody }).body;
  if (body === undefined) return undefined;
  const returns = isBlock(body) ? returnsOf(body) : [body];
  let owner: MemberOwner | undefined;
  for (const r of returns) {
    const o = ownerOfExpr(r, sourceFile, depth);
    if (o === undefined) return undefined;
    if (
      owner !== undefined &&
      (o === 'value'
        ? owner !== 'value'
        : owner === 'value' || o.cls !== owner.cls || o.static !== owner.static)
    ) {
      return undefined;
    }
    owner = o;
  }
  return owner;
}

function ownerOfMember(
  m: MemberDecl,
  sourceFile: SourceFile,
  depth: number,
): MemberOwner | undefined {
  if (isGetAccessorDeclaration(m)) return ownerOfResult(m, sourceFile, depth);
  if (isMethodDeclaration(m) || isMethodSignatureDeclaration(m) || isSetAccessorDeclaration(m)) {
    return undefined;
  }
  if (writtenTypeText(m, sourceFile) !== undefined) return ownerOfType(m.type, sourceFile);
  return isPropertyDeclaration(m) && m.initializer !== undefined
    ? ownerOfExpr(m.initializer, sourceFile, depth)
    : undefined;
}

function memberOfAccess(
  n: PropertyAccessExpression,
  sourceFile: SourceFile,
): MemberDecl | 'value' | undefined {
  const memo = readingMemo(sourceFile).members;
  if (memo.has(n)) return memo.get(n) ?? undefined;
  const owner = ownerOfExpr(n.expression, sourceFile);
  const m =
    owner === undefined
      ? undefined
      : owner === 'value'
        ? 'value'
        : memberIn(owner, n.name.text, sourceFile);
  memo.set(n, m ?? null);
  return m;
}

function memberOfBinding(be: BindingElement, sourceFile: SourceFile): MemberDecl | undefined {
  const memo = readingMemo(sourceFile).members;
  if (memo.has(be)) {
    const known = memo.get(be);
    return known === null || known === 'value' ? undefined : known;
  }
  memo.set(be, null);
  const path: string[] = [];
  let e: Node = be;
  for (; isBindingElement(e); e = e.parent.parent) {
    if (!isObjectBindingPattern(e.parent)) return undefined;
    const key = e.propertyName ?? e.name;
    if (!(isIdentifier(key) || isStringLiteral(key))) return undefined;
    path.unshift(key.text);
  }
  let owner: MemberOwner | undefined;
  if (isVariableDeclaration(e)) {
    owner =
      writtenTypeText(e, sourceFile) !== undefined
        ? ownerOfType(e.type, sourceFile)
        : e.initializer === undefined ||
            isForOfStatement(e.parent.parent) ||
            isForInStatement(e.parent.parent)
          ? undefined
          : ownerOfExpr(e.initializer, sourceFile);
  } else if (isParameterDeclaration(e) && writtenTypeText(e, sourceFile) !== undefined) {
    owner = ownerOfType(e.type, sourceFile);
  }
  let m: MemberDecl | undefined;
  for (const name of path) {
    if (owner === undefined || owner === 'value') return undefined;
    m = memberIn(owner, name, sourceFile);
    if (m === undefined) return undefined;
    owner = ownerOfMember(m, sourceFile, 0);
  }
  memo.set(be, m ?? null);
  return m;
}

function memberTyped(m: MemberDecl, sourceFile: SourceFile): boolean {
  return isGetAccessorDeclaration(m) || isMethodDeclaration(m) || isMethodSignatureDeclaration(m)
    ? writtenResultText(m, sourceFile) !== undefined
    : isSetAccessorDeclaration(m)
      ? false
      : fieldTypeWritten(m, sourceFile);
}

function fieldTypeWritten(
  m: { readonly type?: TypeNode; readonly name: Node; readonly initializer?: Expression },
  sourceFile: SourceFile,
): boolean {
  if (writtenTypeText(m, sourceFile) !== undefined) return true;
  const init = m.initializer === undefined ? undefined : skipParenNodes(m.initializer);
  return (
    init !== undefined &&
    isCallExpression(init) &&
    isIdentifier(init.expression) &&
    TYPED_BUILTIN.test(init.expression.text) &&
    calleeAt(init.expression.text, init) === undefined
  );
}

function callResultWritten(m: MemberDecl, sourceFile: SourceFile): boolean {
  if (isMethodDeclaration(m) || isMethodSignatureDeclaration(m)) return writesResult(m);
  if (isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m)) return false;
  const written = writtenTypeText(m, sourceFile) !== undefined ? m.type : undefined;
  if (written !== undefined) {
    return isFunctionTypeNode(written) && writesResult(written);
  }
  const init = isPropertyDeclaration(m) ? m.initializer : undefined;
  return (
    init !== undefined &&
    (isArrowFunction(skipParenNodes(init)) || isFunctionExpression(skipParenNodes(init))) &&
    writesResult(skipParenNodes(init) as ArrowFunction | FunctionExpression)
  );
}

function isFieldMember(m: MemberDecl): boolean {
  return isPropertyDeclaration(m) || isPropertySignatureDeclaration(m) || isParameterDeclaration(m);
}

function readsOnly(node: Node, sourceFile: SourceFile): boolean {
  const storesNothing = readingMemo(sourceFile).pure;
  const known = storesNothing.get(node);
  if (known !== undefined) return known;
  let bad =
    isCallExpression(node) ||
    isNewExpression(node) ||
    isTaggedTemplateExpression(node) ||
    isDeleteExpression(node) ||
    (isBinaryExpression(node) &&
      node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= SyntaxKind.LastAssignment) ||
    ((isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
      (node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken));
  if (!bad && isPropertyAccessExpression(node)) {
    const name = node.name.text;
    const names = fileNames(sourceFile);
    bad =
      names.accessors.has(name) ||
      !(names.members.has(name) || name === 'length' || /^[xyzwrgba]{1,4}$/.test(name));
  }
  const result =
    !bad && node.forEachChild((c) => (readsOnly(c, sourceFile) ? undefined : true)) !== true;
  storesNothing.set(node, result);
  return result;
}

type Store =
  | { readonly kind: 'value'; readonly expr: Expression; readonly at: Node }
  | {
      readonly kind: 'compound';
      readonly at: Node;
      readonly id: Identifier;
      readonly op: BinaryOperator;
      readonly expr: Expression;
    }
  | { readonly kind: 'opaque'; readonly expr?: Expression; readonly at: Node };

interface ReadingMemo {
  readonly nodes: Map<Node, Reading[]>;
  readonly variables: Map<Node, Reading[]>;
  readonly stores: Map<Node, Store[]>;
  readonly declarations: Map<Node, WalkDeclaration | null>;
  readonly tainted: Map<Node, boolean>;
  readonly pure: Map<Node, boolean>;
  readonly owners: Map<Node, MemberOwner | null>;
  readonly members: Map<Node, MemberDecl | 'value' | null>;
  readonly sites: Map<Node, Map<string, Set<Node>>>;
  taint?: FileTaint;
}
const readingMemos = new WeakMap<SourceFile, ReadingMemo>();
function readingMemo(sourceFile: SourceFile): ReadingMemo {
  let memo = readingMemos.get(sourceFile);
  if (memo === undefined) {
    memo = {
      nodes: new Map(),
      variables: new Map(),
      stores: new Map(),
      declarations: new Map(),
      tainted: new Map(),
      pure: new Map(),
      owners: new Map(),
      members: new Map(),
      sites: new Map(),
    };
    readingMemos.set(sourceFile, memo);
  }
  return memo;
}

const flowSources = (sf: SourceFile): flow.FlowSources =>
  flow.flowSourcesOf(
    (d) => storesOf(d, sf),
    (id) => declarationAt(id, sf),
    readingMemo(sf).sites,
  );

function declarationAt(id: Identifier, sourceFile: SourceFile): WalkDeclaration | undefined {
  const memo = readingMemo(sourceFile).declarations;
  const known = memo.get(id);
  if (known !== undefined) return known ?? undefined;
  const d = walkDeclarationOf(id.text, id);
  memo.set(id, d ?? null);
  return d;
}

function pulledType(v: Node, sourceFile: SourceFile): 'u32' | 'i32' | false {
  const taint = fileTaint(sourceFile);
  return !taint.pulled.has(v) ? false : taint.pulledU32.has(v) ? 'u32' : 'i32';
}

function storesOf(d: VariableDeclaration, sourceFile: SourceFile): Store[] {
  const memo = readingMemo(sourceFile).stores;
  const known = memo.get(d);
  if (known !== undefined) return known;
  const stores: Store[] = [];
  const name = (d.name as Identifier).text;
  if (d.initializer !== undefined) stores.push({ kind: 'value', expr: d.initializer, at: d });
  else if (d.parent.parent !== undefined && isForOfStatement(d.parent.parent)) {
    stores.push({ kind: 'opaque', expr: d.parent.parent.expression, at: d });
  }
  for (const id of identifiersNamed(sourceFile, name)) {
    if (id === d.name || declarationAt(id, sourceFile) !== d) continue;
    const up = skipParenUp(id);
    const p = up.parent;
    if (
      (isPrefixUnaryExpression(p) || isPostfixUnaryExpression(p)) &&
      (p.operator === SyntaxKind.PlusPlusToken || p.operator === SyntaxKind.MinusMinusToken)
    ) {
      const op =
        p.operator === SyntaxKind.PlusPlusToken ? SyntaxKind.PlusToken : SyntaxKind.MinusToken;
      const counter = isForStatement(p.parent) && p.parent.incrementor === p;
      stores.push(
        counter ? { kind: 'opaque', at: p } : { kind: 'compound', id, op, expr: ONE, at: p },
      );
      continue;
    }
    const pattern = destructuringSource(up);
    if (pattern !== undefined) stores.push({ kind: 'opaque', expr: pattern, at: up });
    if (!isBinaryExpression(p) || p.left !== up) continue;
    const k = p.operatorToken.kind;
    if (k === SyntaxKind.EqualsToken) {
      stores.push({ kind: 'value', expr: p.right, at: p });
      continue;
    }
    if (k < SyntaxKind.FirstAssignment || k > SyntaxKind.LastAssignment) continue;
    const base = COMPOUND_BASE.get(k);
    stores.push(
      base === undefined
        ? { kind: 'opaque', expr: p.right, at: p }
        : { kind: 'compound', id, op: base, expr: p.right, at: p },
    );
  }
  memo.set(d, stores);
  return stores;
}

interface FileTaint {
  readonly vars: Set<Node>;
  readonly names: Set<string>;
  readonly members: Set<Node>;
  readonly memberNames: Set<string>;
  readonly fieldNames: Set<string>;
  readonly untypedFieldNames: Set<string>;
  readonly groups: Map<Node, readonly VariableDeclaration[]>;
  readonly pulled: Map<Node, Expression[]>;
  readonly pulledU32: Set<Node>;
}

function accessTainted(
  p: PropertyAccessExpression,
  taint: FileTaint,
  sourceFile: SourceFile,
): boolean {
  const m = memberOfAccess(p, sourceFile);
  if (m === 'value') return false;
  return m !== undefined && !isSetAccessorDeclaration(m)
    ? taint.members.has(m)
    : taint.memberNames.has(p.name.text);
}

function fileTaint(sourceFile: SourceFile): FileTaint {
  const memo = readingMemo(sourceFile);
  if (memo.taint !== undefined) return memo.taint;
  const taint: FileTaint = {
    vars: new Set(),
    names: new Set(),
    members: new Set(),
    memberNames: new Set(),
    fieldNames: new Set(),
    untypedFieldNames: new Set(),
    groups: new Map(),
    pulled: new Map(),
    pulledU32: new Set(),
  };
  const peers: (readonly [Identifier, Expression])[] = [];
  const storeTarget = (access: PropertyAccessExpression): Node | string | undefined => {
    const m = memberOfAccess(access, sourceFile);
    if (m === undefined || isSetAccessorDeclaration(m as Node)) return access.name.text;
    return m !== 'value' && isFieldMember(m) && !memberTyped(m, sourceFile) ? m : undefined;
  };
  const vars: {
    d: VariableDeclaration | BindingElement;
    exprs: Expression[];
    member?: MemberDecl;
    names?: readonly string[];
  }[] = [];
  const named: { name: string; exprs: Expression[] }[] = [];
  const members = new Map<Node, { name: string; field: boolean; exprs: Expression[] }>();
  const memberEntry = (d: Node, name: string, field: boolean): Expression[] => {
    let entry = members.get(d);
    if (entry === undefined) members.set(d, (entry = { name, field, exprs: [] }));
    return entry.exprs;
  };
  const loose = new Map<string, Expression[]>();
  const untypedFields = new Map<string, Node[]>();
  const readByBitOperator = new Set<Node>();
  const visit = (n: Node): void => {
    for (const operand of untypedTreeSource(n) ? bitOperands(n) : []) {
      const d = isIdentifier(operand) ? declarationAt(operand, sourceFile) : undefined;
      if (d !== undefined) readByBitOperator.add(d);
    }
    peers.push(...peerOperands(n));
    if (
      isVariableDeclaration(n) &&
      isIdentifier(n.name) &&
      writtenTypeText(n, sourceFile) === undefined
    ) {
      const exprs = storesOf(n, sourceFile).flatMap((s) => (s.expr === undefined ? [] : [s.expr]));
      vars.push({ d: n, exprs });
    }
    if (
      (isFunctionDeclaration(n) || isArrowFunction(n) || isFunctionExpression(n)) &&
      n.body !== undefined &&
      writtenResultText(n, sourceFile) === undefined
    ) {
      const name =
        n.name !== undefined && isIdentifier(n.name)
          ? n.name.text
          : isVariableDeclaration(n.parent) && isIdentifier(n.parent.name)
            ? n.parent.name.text
            : undefined;
      if (name !== undefined) {
        named.push({ name, exprs: isBlock(n.body) ? returnsOf(n.body) : [n.body] });
      }
    }
    if (
      (isMethodDeclaration(n) || isGetAccessorDeclaration(n)) &&
      isIdentifier(n.name) &&
      n.body !== undefined &&
      writtenResultText(n, sourceFile) === undefined
    ) {
      memberEntry(n, n.name.text, false).push(...returnsOf(n.body));
    }
    if (isBindingElement(n) && isIdentifier(n.name)) {
      let root: Node = n;
      while (
        isBindingElement(root) ||
        isArrayBindingPattern(root) ||
        isObjectBindingPattern(root)
      ) {
        root = root.parent;
      }
      const exprs: Expression[] = [];
      if (n.initializer !== undefined) exprs.push(n.initializer);
      if (isVariableDeclaration(root)) {
        if (root.initializer !== undefined) exprs.push(root.initializer);
        const loop = root.parent.parent;
        if (loop !== undefined && (isForOfStatement(loop) || isForInStatement(loop))) {
          exprs.push(loop.expression);
        }
      } else if (isParameterDeclaration(root)) {
        exprs.push(...bigLiteralsOf(sourceFile));
      }
      for (const id of identifiersNamed(sourceFile, n.name.text)) {
        if (id === n.name || declarationAt(id, sourceFile) !== n) continue;
        const up = skipParenUp(id);
        if (isBinaryExpression(up.parent) && up.parent.left === up) exprs.push(up.parent.right);
      }
      const member = memberOfBinding(n, sourceFile);
      if (member !== undefined && !isSetAccessorDeclaration(member)) {
        vars.push({ d: n, exprs, member });
      } else {
        const names: string[] = [];
        for (let e: Node = n; isBindingElement(e); e = e.parent.parent) {
          if (!isObjectBindingPattern(e.parent)) continue;
          const key = e.propertyName ?? e.name;
          names.push(
            isIdentifier(key) || isStringLiteral(key) || isNumericLiteral(key) ? key.text : '*',
          );
        }
        vars.push({ d: n, exprs, names });
      }
    }
    if (
      (isPropertyDeclaration(n) || isPropertySignatureDeclaration(n)) &&
      isIdentifier(n.name) &&
      !fieldTypeWritten(n, sourceFile)
    ) {
      const list = untypedFields.get(n.name.text);
      if (list === undefined) untypedFields.set(n.name.text, [n]);
      else list.push(n);
      taint.untypedFieldNames.add(n.name.text);
      const exprs = memberEntry(n, n.name.text, true);
      if (isPropertyDeclaration(n) && n.initializer !== undefined) exprs.push(n.initializer);
    }
    if (
      isBinaryExpression(n) &&
      isPropertyAccessExpression(n.left) &&
      n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= SyntaxKind.LastAssignment
    ) {
      const target = storeTarget(n.left);
      if (typeof target === 'string') {
        const list = loose.get(target);
        if (list === undefined) loose.set(target, [n.right]);
        else list.push(n.right);
      } else if (target !== undefined) {
        memberEntry(target, n.left.name.text, true).push(n.right);
      }
    }
    if (
      (isPropertyAssignment(n) || isShorthandPropertyAssignment(n)) &&
      isObjectLiteralExpression(n.parent) &&
      (isIdentifier(n.name) || isStringLiteral(n.name))
    ) {
      const name = n.name.text;
      const value = isPropertyAssignment(n) ? n.initializer : n.name;
      const list = loose.get(name);
      if (list === undefined) loose.set(name, [value]);
      else list.push(value);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  const reaches = (e: Node): boolean => {
    if (untypedTreeSource(e)) return true;
    if (writtenConversion(e)) return false;
    if (isIdentifier(e)) {
      const d = declarationAt(e, sourceFile);
      if (d !== undefined && taint.vars.has(d)) return true;
      const p = e.parent;
      if (isCallExpression(p) && p.expression === e && taint.names.has(e.text)) return true;
      if (isPropertyAccessExpression(p) && p.name === e && accessTainted(p, taint, sourceFile)) {
        return true;
      }
    }
    return eachValueChild(e, (c) => (reaches(c) ? true : undefined)) === true;
  };
  const taintMember = (d: Node, name: string, field: boolean): boolean => {
    if (taint.members.has(d)) return false;
    taint.members.add(d);
    taint.memberNames.add(name);
    if (field) taint.fieldNames.add(name);
    return true;
  };
  const looseTainted = new Set<string>();
  const floats = floatStored(vars);
  for (let changed = true; changed;) {
    changed = false;
    for (const [id, other] of peers) {
      const d = declarationAt(id, sourceFile);
      if (d === undefined || !isVariableDeclaration(d) || taint.pulled.get(d)?.includes(other))
        continue;
      if (writtenTypeText(d, sourceFile) !== undefined || floats.has(d) || !reaches(other))
        continue;
      taint.pulled.set(d, [...(taint.pulled.get(d) ?? []), other]);
      changed = !taint.vars.has(d) || changed;
      taint.vars.add(d);
    }
    for (const v of vars) {
      if (taint.vars.has(v.d)) continue;
      const byMember =
        v.member !== undefined
          ? taint.members.has(v.member)
          : (v.names ?? []).some(
              (name) => taint.memberNames.has(name) || (name === '*' && taint.memberNames.size > 0),
            );
      if (byMember || readByBitOperator.has(v.d) || v.exprs.some(reaches)) {
        taint.vars.add(v.d);
        changed = true;
      }
    }
    for (const f of named) {
      if (!taint.names.has(f.name) && f.exprs.some(reaches)) {
        taint.names.add(f.name);
        changed = true;
      }
    }
    for (const [d, m] of members) {
      if (!taint.members.has(d) && m.exprs.some(reaches)) {
        changed = taintMember(d, m.name, m.field) || changed;
      }
    }
    for (const [name, exprs] of loose) {
      if (!looseTainted.has(name) && exprs.some(reaches)) {
        looseTainted.add(name);
        taint.memberNames.add(name);
        taint.fieldNames.add(name);
        for (const d of untypedFields.get(name) ?? []) taintMember(d, name, true);
        changed = true;
      }
    }
  }
  const big = reachedBy(
    [...vars.map((v) => [v.d, v.exprs] as const), ...taint.pulled],
    (e, from) => from.has(declarationAt(e, sourceFile)!) || taint.names.has(e.text),
  );
  for (const d of taint.pulled.keys()) if (big.has(d)) taint.pulledU32.add(d);
  const keyOfName = (name: string): string => `name:${name}`;
  const keyOfLoose = (name: string): string => `loose:${name}`;
  const keyOfMemberName = (name: string): string => `member:${name}`;
  const edges = new Map<Node | string, (Node | string)[]>();
  const readsOf = (exprs: readonly Expression[]): (Node | string)[] => {
    const out: (Node | string)[] = [];
    const visit = (e: Node): void => {
      if (isIdentifier(e)) {
        const d = declarationAt(e, sourceFile);
        if (d !== undefined && taint.vars.has(d)) out.push(d);
        const p = e.parent;
        if (isCallExpression(p) && p.expression === e && taint.names.has(e.text)) {
          out.push(keyOfName(e.text));
        }
        if (isPropertyAccessExpression(p) && p.name === e) {
          const m = memberOfAccess(p, sourceFile);
          if (m !== undefined && m !== 'value' && !isSetAccessorDeclaration(m)) {
            if (taint.members.has(m)) out.push(m);
          } else if (m === undefined && taint.memberNames.has(e.text)) {
            out.push(keyOfMemberName(e.text));
          }
        }
      }
      eachValueChild(e, visit);
    };
    exprs.forEach(visit);
    return out;
  };
  for (const v of vars) {
    if (!taint.vars.has(v.d)) continue;
    const reads = readsOf(v.exprs);
    if (v.member !== undefined) {
      if (taint.members.has(v.member)) reads.push(v.member);
    } else {
      for (const name of v.names ?? [])
        if (taint.memberNames.has(name)) reads.push(keyOfMemberName(name));
    }
    edges.set(v.d, reads);
  }
  for (const f of named) {
    if (!taint.names.has(f.name)) continue;
    const key = keyOfName(f.name);
    edges.set(key, [...(edges.get(key) ?? []), ...readsOf(f.exprs)]);
  }
  const byName = new Map<string, (Node | string)[]>();
  const addByName = (name: string, key: Node | string): void => {
    const list = byName.get(name);
    if (list === undefined) byName.set(name, [key]);
    else list.push(key);
  };
  for (const [d, m] of members) {
    if (!taint.members.has(d)) continue;
    const reads = readsOf(m.exprs);
    if (m.field && looseTainted.has(m.name)) reads.push(keyOfLoose(m.name));
    edges.set(d, reads);
    addByName(m.name, d);
  }
  for (const [name, exprs] of loose) {
    if (!looseTainted.has(name)) continue;
    edges.set(keyOfLoose(name), readsOf(exprs));
    addByName(name, keyOfLoose(name));
  }
  for (const [name, keys] of byName) edges.set(keyOfMemberName(name), keys);
  const index = new Map<Node | string, number>();
  const low = new Map<Node | string, number>();
  const stack: (Node | string)[] = [];
  const onStack = new Set<Node | string>();
  let counter = 0;
  const connect = (v: Node | string): void => {
    index.set(v, counter);
    low.set(v, counter);
    counter++;
    stack.push(v);
    onStack.add(v);
    for (const w of edges.get(v) ?? []) {
      if (!index.has(w)) {
        connect(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const group: VariableDeclaration[] = [];
      for (;;) {
        const w = stack.pop()!;
        onStack.delete(w);
        if (typeof w !== 'string' && isVariableDeclaration(w as Node)) {
          group.push(w as VariableDeclaration);
        }
        if (w === v) break;
      }
      for (const d of group) taint.groups.set(d, group);
    }
  };
  for (const v of edges.keys()) if (!index.has(v)) connect(v);
  memo.taint = taint;
  return taint;
}

function bigLiteralsOf(sourceFile: SourceFile): Expression[] {
  const out: Expression[] = [];
  const visit = (n: Node): void => {
    if (untypedTreeSource(n)) out.push(n as Expression);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

const untypedTreeSource = (n: Node): boolean =>
  isTreeSource(n, (e) => typedNode(e) || isElementAccessExpression(e));

function taintedNode(node: Node, sourceFile: SourceFile): boolean {
  const memo = readingMemo(sourceFile);
  const known = memo.tainted.get(node);
  if (known !== undefined) return known;
  const taint = fileTaint(sourceFile);
  let result: boolean;
  if (untypedTreeSource(node)) result = true;
  else if (isNumericLiteral(node) || writtenConversion(node)) result = false;
  else if (isIdentifier(node)) {
    const d = declarationAt(node, sourceFile);
    const p = node.parent;
    result =
      (d !== undefined && taint.vars.has(d)) ||
      (isCallExpression(p) && p.expression === node && taint.names.has(node.text)) ||
      (isPropertyAccessExpression(p) && p.name === node && accessTainted(p, taint, sourceFile));
  } else {
    result = eachValueChild(node, (c) => (taintedNode(c, sourceFile) ? true : undefined)) === true;
  }
  memo.tainted.set(node, result);
  return result;
}

interface ReadingWalk {
  readonly stack: Set<Node>;
  steps: number;
  readonly pending: Map<Node, Reading[]>;
  deps: Set<Node | 'cut' | 'steps'>;
  bootstrap: boolean;
}

class TooDeep {
  constructor(readonly node: Expression) {}
}
const READING_RESTARTS = 256;

export function readingsFrom(node: Expression): Reading[] {
  const sourceFile = node.getSourceFile();
  if (!taintedNode(skipParenNodes(node), sourceFile)) return [];
  const targets: Expression[] = [node];
  for (let restart = 0; restart < READING_RESTARTS; restart++) {
    const target = targets[targets.length - 1]!;
    try {
      const r = readingsOfNode(target, sourceFile, freshWalk());
      targets.pop();
      if (targets.length === 0) return r;
    } catch (e) {
      if (e instanceof TooDeep) targets.push(e.node);
      else if (e instanceof RangeError) return [UNPROVEN];
      else throw e;
    }
  }
  return [UNPROVEN];
}

function freshWalk(): ReadingWalk {
  return { stack: new Set(), steps: 0, pending: new Map(), deps: new Set(), bootstrap: false };
}

const numberReading = (x: number): Reading => ({ u32: x, ts: x, tree: false, picks: [] });

function readingsOfNode(e: Expression, sourceFile: SourceFile, w: ReadingWalk): Reading[] {
  const n = skipParenNodes(e);
  const memo = readingMemo(sourceFile).nodes;
  const known = memo.get(n);
  if (known !== undefined) return known;
  if (w.stack.has(n)) {
    w.deps.add('cut');
    return [taintedNode(n, sourceFile) ? UNPROVEN : UNKNOWN];
  }
  if (w.stack.size > READING_DEPTH) throw new TooDeep(n);
  if (++w.steps > READING_STEP_LIMIT) {
    w.deps.add('steps');
    return [UNPROVEN];
  }
  const outer = w.deps;
  w.deps = new Set();
  w.stack.add(n);
  let r = readingsAt(n, sourceFile, w);
  w.stack.delete(n);
  if (!r.some((x) => x.tree || x.unknown)) {
    const c = constNumber(n);
    if (c !== undefined) r = [numberReading(c)];
  }
  if (w.deps.size === 0) memo.set(n, r);
  for (const d of w.deps) outer.add(d);
  w.deps = outer;
  return r;
}

function plainVariableReadings(d: VariableDeclaration, sourceFile: SourceFile): Reading[] {
  const out: Reading[] = [];
  for (const s of storesOf(d, sourceFile)) {
    const c = s.kind === 'value' ? constNumber(s.expr) : undefined;
    out.push(c === undefined ? UNKNOWN : numberReading(c));
  }
  return boundedReadings(out.map((x) => ({ ...x, picks: [[d, readingValue(x)] as const] })));
}

function variableReadings(
  d: VariableDeclaration,
  sourceFile: SourceFile,
  w: ReadingWalk,
): Reading[] {
  const memo = readingMemo(sourceFile).variables;
  const known = memo.get(d);
  if (known !== undefined) return known;
  if (!fileTaint(sourceFile).vars.has(d)) {
    const plain = plainVariableReadings(d, sourceFile);
    memo.set(d, plain);
    return plain;
  }
  const pending = w.pending.get(d);
  if (pending !== undefined) {
    w.deps.add(d);
    if (pending.length === 0) w.bootstrap = true;
    return pending;
  }
  const group = (fileTaint(sourceFile).groups.get(d) ?? [d]).filter((v) => !memo.has(v));
  if (!group.includes(d)) group.push(d);
  const own: ReadingWalk = {
    stack: new Set(),
    steps: 0,
    pending: w.pending,
    deps: new Set(),
    bootstrap: false,
  };
  const values = new Map<VariableDeclaration, Reading[]>();
  for (const v of group) {
    values.set(v, []);
    w.pending.set(v, []);
  }
  let settled = false;
  const reassigned = group.some((v) => storesOf(v, sourceFile).length > (v.initializer ? 1 : 0));
  const executions = groupExecutions(group, (v) => storesOf(v, sourceFile));
  let round = 0;
  for (; round < Math.min(READING_ROUNDS, executions) && !settled; round++) {
    settled = true;
    for (const v of group) {
      const next: Reading[] = [];
      for (const s of storesOf(v, sourceFile)) next.push(...storedReadings(v, s, sourceFile, own));
      const bounded = boundedReadings(heldByTreeVariable(next, pulledType(v, sourceFile)));
      if (!sameReadings(bounded, values.get(v)!)) settled = false;
      values.set(v, bounded);
      w.pending.set(v, bounded);
    }
    if (own.steps > READING_STEP_LIMIT) break;
  }
  if (round === executions && own.steps <= READING_STEP_LIMIT) settled = true;
  for (const v of group) {
    const found = markReassigned(values.get(v)!, reassigned);
    values.set(v, settled ? found : [...found, found.some((x) => x.tree) ? UNPROVEN : UNKNOWN]);
    w.pending.delete(v);
    own.deps.delete(v);
  }
  own.deps.delete('steps');
  if (own.deps.size === 0) for (const v of group) memo.set(v, values.get(v)!);
  for (const x of own.deps) w.deps.add(x);
  return values.get(d)!;
}

function storedReadings(
  d: VariableDeclaration,
  s: Store,
  sourceFile: SourceFile,
  w: ReadingWalk,
): Reading[] {
  const picked = (x: Reading, key: string): Reading =>
    flow.pickedAt(readingMemo(sourceFile).sites, d, s.at, x, key);
  if (s.kind === 'opaque') {
    const tree = s.expr !== undefined && taintedNode(s.expr, sourceFile);
    return [picked(tree ? UNPROVEN : UNKNOWN, tree ? '!' : '?')];
  }
  const before = w.bootstrap;
  w.bootstrap = false;
  const xs =
    s.kind === 'value'
      ? readingsOfNode(s.expr, sourceFile, w)
      : (binaryReadingsOf(s.id.parent, s.op, s.id, s.expr, sourceFile, w) ?? []);
  const first = w.bootstrap;
  w.bootstrap = before;
  if (xs.length === 0) return first ? [] : [picked(UNKNOWN, '?')];
  return xs.map((x) => picked(x, readingValue(x)));
}

const VALUE_BUILTINS = new Set(['abs', 'min', 'max', 'clamp', 'sign']);

function readingsAt(n: Expression, sourceFile: SourceFile, w: ReadingWalk): Reading[] {
  const of = (e: Expression): Reading[] => readingsOfNode(e, sourceFile, w);
  const unproven = (): Reading[] => (taintedNode(n, sourceFile) ? [UNPROVEN] : []);
  const unpicked = (xs: readonly Reading[]): Reading[] => xs.map((x) => ({ ...x, picks: [] }));
  const arms = (xs: readonly Expression[]): Reading[] => {
    const all = xs.map(of);
    const read = all.flatMap((a) => (a.length === 0 ? [UNKNOWN] : a));
    return all.some((a) => a.length > 0) ? boundedReadings(heldByTreeVariable(read)) : [];
  };
  if (isNumericLiteral(n)) return [numberReading(Number(n.text))];
  if (
    isAsExpression(n) ||
    isNonNullExpression(n) ||
    isTypeAssertion(n) ||
    isSatisfiesExpression(n)
  ) {
    return of(n.expression);
  }
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (k === SyntaxKind.CommaToken || k === SyntaxKind.EqualsToken) return of(n.right);
    if (k === SyntaxKind.QuestionQuestionToken) return arms([n.left, n.right]);
    const r = binaryReadingsOf(n, k, n.left, n.right, sourceFile, w);
    if (r !== undefined) return r;
    if (
      k === SyntaxKind.SlashToken ||
      k === SyntaxKind.PercentToken ||
      k === SyntaxKind.GreaterThanGreaterThanGreaterThanToken ||
      k === SyntaxKind.AsteriskAsteriskToken
    ) {
      const read = (x: Expression) => of(x).some((r) => r.tree || r.unknown === true);
      return [n.left, n.right].some(read) ? [UNKNOWN] : [];
    }
    return [];
  }
  if (isPrefixUnaryExpression(n)) {
    if (n.operator === SyntaxKind.PlusToken) return of(n.operand);
    const tilde = n.operator === SyntaxKind.TildeToken;
    if (!tilde && n.operator !== SyntaxKind.MinusToken) return unproven();
    if (!tilde && constantTree(n.operand)) {
      const v = -(constNumber(n.operand) ?? NaN);
      if (bitOperands(skipParenNodes(n.operand)).length === 0 || !Number.isInteger(v)) return [];
      return v === (v | 0)
        ? [signedReading(v)]
        : isBigNumber(v)
          ? [{ ...numberReading(v), tree: true }]
          : [];
    }
    return of(n.operand).map((p) => {
      if (p.unknown || p.unproven) return p;
      if (p.agreeing === true) return { ...CONGRUENT, picks: p.picks };
      const t = tilde ? ~p.ts : -p.ts;
      if (!p.tree) return tilde ? signedReading(t, p.picks) : { ...p, u32: t, ts: t };
      const wrapped = tilde ? ~p.u32 : -p.u32;
      return { ...p, u32: p.signed === true ? wrapped | 0 : wrapped >>> 0, ts: t };
    });
  }
  if (isIdentifier(n)) {
    const d = declarationAt(n, sourceFile);
    if (d === undefined) return unproven();
    if (isBindingElement(d)) {
      const m = memberOfBinding(d, sourceFile);
      if (m !== undefined && memberTyped(m, sourceFile)) return [];
      if (fileTaint(sourceFile).vars.has(d)) return [UNPROVEN];
      return m !== undefined && isFieldMember(m) ? [UNPROVEN] : [UNKNOWN];
    }
    if (!isVariableDeclaration(d) || !isIdentifier(d.name)) return [];
    if (writtenTypeText(d, sourceFile) !== undefined) return [];
    return flow.reachingReadings(variableReadings(d, sourceFile, w), d, n, flowSources(sourceFile));
  }
  if (isConditionalExpression(n)) {
    if (typedNode(n.whenTrue) || typedNode(n.whenFalse)) {
      const other = typedNode(n.whenTrue) ? n.whenFalse : n.whenTrue;
      const typed = typedNode(n.whenTrue) ? n.whenTrue : n.whenFalse;
      if (/^i32\(|^ii$/.test(skipParenNodes(typed).getText(sourceFile))) return [];
      return of(other);
    }
    return arms([n.whenTrue, n.whenFalse]);
  }
  if (isCallExpression(n) && isIdentifier(n.expression)) {
    const callee = n.expression.text;
    if (callee === 'select' && n.arguments.length === 3) {
      return arms([n.arguments[0]!, n.arguments[1]!]);
    }
    const f = calleeAt(callee, n);
    if (f === undefined) {
      if (TYPED_BUILTIN.test(callee)) return [];
      if (VALUE_BUILTINS.has(callee)) {
        const args = n.arguments.map((a) => readingsOfNode(a, sourceFile, w));
        const pure = () => readsOnly(n, sourceFile);
        const together = (x: Reading, y: Reading) => flow.coexist(x, y, n, flowSources(sourceFile));
        return builtinReadingsOf(callee, args, () => taintedNode(n, sourceFile), pure, w, together);
      }
      const args = n.arguments.map(of);
      if (args.some((a) => a.some((x) => x.tree && !exactSigned(x)))) return [UNPROVEN];
      if (args.some((a) => a.some(exactSigned))) {
        return COUNTING_BUILTINS.has(callee) ? [{ ...AGREEING, bound: 32 }] : [UNPROVEN];
      }
      return args.some((a) => a.length > 0) ? [UNKNOWN] : [];
    }
    if (f.body === undefined) return unproven();
    const result = writtenResultText(f, sourceFile);
    if (result !== undefined && (f.typeParameters ?? []).some((t) => t.name.text === result)) {
      return unpicked(arms([...n.arguments]));
    }
    if (result !== undefined) return [];
    if (!isBlock(f.body)) return unpicked(arms([f.body]));
    return unpicked(arms(returnsOf(f.body)));
  }
  const member =
    isCallExpression(n) && isPropertyAccessExpression(n.expression)
      ? { access: n.expression, getter: false }
      : isPropertyAccessExpression(n)
        ? { access: n, getter: true }
        : undefined;
  if (member !== undefined) {
    const name = member.access.name.text;
    const object = skipParenNodes(member.access.expression);
    const m = memberOfAccess(member.access, sourceFile);
    if (m === 'value') return [];
    if (m !== undefined && !isSetAccessorDeclaration(m)) {
      const callable = isMethodDeclaration(m) || isMethodSignatureDeclaration(m);
      if (member.getter === callable) return unproven();
      if (memberTyped(m, sourceFile)) {
        if (callable && (m.typeParameters ?? []).length > 0) return unproven();
        return [];
      }
      if (isGetAccessorDeclaration(m) || isMethodDeclaration(m)) {
        return m.body === undefined ? unproven() : unpicked(arms(returnsOf(m.body)));
      }
      return [UNPROVEN];
    }
    const returns: Expression[] = [];
    let typedResult = false;
    for (const id of identifiersNamed(sourceFile, name)) {
      const p = id.parent;
      const kind = member.getter ? isGetAccessorDeclaration(p) : isMethodDeclaration(p);
      if (!kind) continue;
      const d = p as MethodDeclaration | GetAccessorDeclaration;
      if (writtenResultText(d, sourceFile) !== undefined) typedResult = true;
      else if (d.body !== undefined) returns.push(...returnsOf(d.body));
    }
    const taint = fileTaint(sourceFile);
    if (member.getter && (taint.untypedFieldNames.has(name) || taint.fieldNames.has(name))) {
      return [UNPROVEN];
    }
    if (returns.length > 0) return unpicked(arms(returns));
    if (typedResult) return [];
    if (
      (member.getter && fileNames(sourceFile).typed.has(name)) ||
      typedNode(object) ||
      (isCallExpression(object) &&
        isIdentifier(object.expression) &&
        TYPED_BUILTIN.test(object.expression.text))
    ) {
      return [];
    }
  }
  return unproven();
}

function binaryReadingsOf(
  node: Node,
  k: SyntaxKind,
  left: Expression,
  right: Expression,
  sourceFile: SourceFile,
  w: ReadingWalk,
): Reading[] | undefined {
  const bit = BITWISE.has(k);
  const arith =
    k === SyntaxKind.PlusToken || k === SyntaxKind.MinusToken || k === SyntaxKind.AsteriskToken;
  if (!bit && !arith) return undefined;
  const lv = writtenNumber(left);
  const rv = writtenNumber(right);
  const rootOf = (ua: number, ub: number): number =>
    k === SyntaxKind.BarToken
      ? (ua | ub) >>> 0
      : k === SyntaxKind.AmpersandToken
        ? (ua & ub) >>> 0
        : k === SyntaxKind.CaretToken
          ? (ua ^ ub) >>> 0
          : k === SyntaxKind.LessThanLessThanToken
            ? (ua << (ub & 31)) >>> 0
            : ua >>> (ub & 31);
  if (bit && lv !== undefined && rv !== undefined && (isBigNumber(lv) || isBigNumber(rv))) {
    const u = rootOf(lv >>> 0, rv >>> 0);
    return [{ u32: u, ts: u | 0, tree: true, picks: [] }];
  }
  if (constantTree(left) && constantTree(right)) {
    const [x, y] = [constNumber(left), constNumber(right)];
    return bit && x !== undefined && y !== undefined
      ? [signedReading(typeScriptBitOp(k, x, y))]
      : [];
  }
  const as = lv !== undefined ? [numberReading(lv)] : readingsOfNode(left, sourceFile, w);
  const bs = rv !== undefined ? [numberReading(rv)] : readingsOfNode(right, sourceFile, w);
  w.steps += as.length * bs.length;
  if (w.steps > READING_STEP_LIMIT) {
    w.deps.add('steps');
    return [UNPROVEN];
  }
  const op = (x: number, y: number, unsigned: boolean): number => {
    switch (k) {
      case SyntaxKind.PlusToken:
        return unsigned ? (x + y) >>> 0 : x + y;
      case SyntaxKind.MinusToken:
        return unsigned ? (x - y) >>> 0 : x - y;
      case SyntaxKind.AsteriskToken:
        return unsigned ? Math.imul(x, y) >>> 0 : x * y;
      case SyntaxKind.BarToken:
        return unsigned ? (x | y) >>> 0 : x | y;
      case SyntaxKind.AmpersandToken:
        return unsigned ? (x & y) >>> 0 : x & y;
      case SyntaxKind.CaretToken:
        return unsigned ? (x ^ y) >>> 0 : x ^ y;
      case SyntaxKind.LessThanLessThanToken:
        return unsigned ? (x << (y & 31)) >>> 0 : x << (y & 31);
      default:
        return unsigned ? x >>> (y & 31) : x >> (y & 31);
    }
  };
  const typedPart = (e: Expression) =>
    typedNode(e) || isElementAccessExpression(e) || isPropertyAccessExpression(e);
  const shiftByTypedAmount =
    (bs.length === 0 || (rv === undefined && containsPart(right, typedPart))) &&
    (k === SyntaxKind.LessThanLessThanToken || k === SyntaxKind.GreaterThanGreaterThanToken);
  const keepsCongruence = k !== SyntaxKind.GreaterThanGreaterThanToken;
  const withoutNumbers = (x: Reading): boolean =>
    plainUnproven(x) || (!keepsCongruence && (x.unproven === true || x.agreeing === true));
  if (
    (as.length === 0 && bs.some(withoutNumbers)) ||
    (bs.length === 0 && as.some(withoutNumbers))
  ) {
    return [UNPROVEN];
  }
  if (shiftByTypedAmount && as.some((x) => x.tree && !(x.u32 === 0 && x.ts === 0))) {
    const exact = as.every((x) => !x.tree || exactSigned(x));
    return [exact ? AGREEING : keepsCongruence ? CONGRUENT : UNPROVEN];
  }
  const typedSide = as.length === 0 ? left : bs.length === 0 ? right : undefined;
  const typedShift = k === SyntaxKind.LessThanLessThanToken || !keepsCongruence;
  if (typedSide !== undefined && !typedShift) {
    const besideTyped = typedSide === left ? bs : as;
    const peer = peerScalar(typedSide, {
      sourceFile,
      refused: new Set(),
      tainted: new Map(),
      reached: [],
    });
    const differing = besideTyped.some((x) => x.congruent === true || provenDiffering(x));
    if (peer === 'i32' && besideTyped.some(pastInt32)) return [UNPROVEN];
    const typedMask =
      k === SyntaxKind.AmpersandToken ? maskValue(typedSide, constantOf) : undefined;
    if (typedMask !== undefined && !besideTyped.some((x) => x.unknown || plainUnproven(x))) {
      return [{ ...AGREEING, bound: typedMask }];
    }
    if (peer !== 'i32' && peer !== 'f32' && differing) return [CONGRUENT];
  }
  const wrapped = (x: number, y: number): number =>
    k === SyntaxKind.AsteriskToken ? Math.imul(x, y) : op(x, y, false) | 0;
  const pure = readsOnly(node, sourceFile);
  const out: Reading[] = [];
  for (const a of as) {
    for (const b of bs) {
      if (!flow.coexist(a, b, node, flowSources(sourceFile))) continue;
      let picks = mergedPicks(a.picks, b.picks);
      if (picks === undefined) {
        if (pure) continue;
        picks = [];
      }
      const tree = a.tree || b.tree;
      const push = (r: Reading) =>
        out.push(a.reassigned || b.reassigned ? { ...r, reassigned: true } : r);
      if (a.unknown || b.unknown || plainUnproven(a) || plainUnproven(b)) {
        out.push({ ...(tree ? UNPROVEN : UNKNOWN), picks });
      } else if (a.unproven || b.unproven || a.agreeing || b.agreeing) {
        const kept = keepsCongruence ? CONGRUENT : UNPROVEN;
        out.push({ ...(agreeingBound(k, a, b) ?? kept), picks });
      } else if (!tree) {
        if (bit && (isBigNumber(a.ts) || isBigNumber(b.ts))) {
          const u = rootOf(a.ts >>> 0, b.ts >>> 0);
          push({ u32: u, ts: u | 0, tree: true, picks });
        } else if (bit) {
          push(signedReading(op(a.ts, b.ts, false), picks));
        } else {
          const t = op(a.ts, b.ts, false);
          push({ u32: t, ts: t, tree: false, picks });
        }
      } else if (signedPair(a, b)) {
        push({ ...signedReading(op(a.ts, b.ts, false), picks), u32: wrapped(a.u32, b.u32) });
      } else {
        push({ u32: op(a.u32, b.u32, true), ts: op(a.ts, b.ts, false), tree: true, picks });
      }
    }
  }
  return boundedReadings(out);
}

interface ReadingsRefusal {
  readonly node: Expression;
  readonly operation: Node;
  readonly operator: string;
  readonly readings: TwoReadings;
  readonly peer?: 'i32' | 'u32';
  readonly target: boolean;
  diagnostic: TsCompilerDiagnostic;
}

const readingsRefusalsOf = new WeakMap<SourceFile, ReadingsRefusal[]>();

function declaredWith(name: string, at: Node, type: string): string | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !isVariableDeclaration(d) || d.initializer === undefined) return undefined;
  const list = d.parent;
  const keyword = isVariableDeclarationList(list) && list.flags & NodeFlags.Const ? 'const' : 'let';
  return `${keyword} ${name}: ${type} = ${d.initializer.getText().replace(/\s+/g, ' ')}`;
}

function readingsRemedy(r: ReadingsRefusal, type: 'u32' | 'i32' | null): string {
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
  sourceFile: SourceFile,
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

export function kindlessSource(node: Expression, depth = 0): boolean {
  const n = skipParenNodes(node);
  const sourceFile = n.getSourceFile();
  if (depth > 16) return false;
  const part = (e: Expression) =>
    writtenNumber(e) !== undefined || writtenBitTree(e) || inferredInteger(e, depth + 1);
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return kindlessSource(n.left, depth + 1);
    }
    const op =
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken ||
      k === SyntaxKind.BarToken ||
      k === SyntaxKind.AmpersandToken ||
      k === SyntaxKind.CaretToken;
    return (
      op &&
      part(n.left) &&
      part(n.right) &&
      (kindlessSource(n.left, depth + 1) || kindlessSource(n.right, depth + 1))
    );
  }
  if (
    isPrefixUnaryExpression(n) &&
    (n.operator === SyntaxKind.MinusToken || n.operator === SyntaxKind.TildeToken)
  ) {
    return kindlessSource(n.operand, depth + 1);
  }
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      isVariableDeclaration(d) &&
      isSourceFile(d.parent.parent.parent) &&
      writtenTypeText(d, sourceFile) === undefined &&
      d.initializer !== undefined &&
      writtenBitTree(d.initializer)
    );
  }
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every((e) => part(e)) && carried.some((e) => kindlessSource(e, depth + 1));
  }
  if (isCallExpression(n) && isIdentifier(n.expression)) {
    const f = functionNamed(sourceFile, n.expression.text);
    if (f?.body === undefined) return false;
    const generic = genericArgument(f, n, sourceFile);
    if (generic !== undefined) return generic !== null && inferredInteger(generic, depth + 1);
    if (writtenResultText(f, sourceFile) !== undefined) return false;
    const returns: ReturnStatement[] = [];
    const walk = (x: Node): void => {
      if (isReturnStatement(x)) returns.push(x);
      else if (!isFunctionLike(x)) x.forEachChild(walk);
    };
    f.body.forEachChild(walk);
    return (
      returns.length > 0 &&
      returns.every((r) => r.expression !== undefined && inferredInteger(r.expression, depth + 1))
    );
  }
  return false;
}

export function reassignedAnywhere(d: VariableDeclaration): boolean {
  if (!isIdentifier(d.name)) return false;
  const name = d.name.text;
  return identifiersNamed(d.getSourceFile(), name).some((id) => {
    if (id === d.name) return false;
    const p = skipParenUp(id);
    const parent = p.parent;
    const target =
      (isBinaryExpression(parent) &&
        parent.left === p &&
        parent.operatorToken.kind >= SyntaxKind.FirstAssignment &&
        parent.operatorToken.kind <= SyntaxKind.LastAssignment) ||
      ((isPrefixUnaryExpression(parent) || isPostfixUnaryExpression(parent)) &&
        (parent.operator === SyntaxKind.PlusPlusToken ||
          parent.operator === SyntaxKind.MinusMinusToken));
    return target && declarationOf(name, id) === d;
  });
}

function writesResult(f: SignatureDeclaration): boolean {
  const result = writtenResultText(f, f.getSourceFile());
  return result !== undefined && !(f.typeParameters ?? []).some((t) => t.name.text === result);
}

export function provenTyped(node: Expression, depth = 0): boolean {
  const n = skipParenNodes(node);
  if (depth > 32) return false;
  if (writtenNumber(n) !== undefined) return false;
  if (isCallExpression(n)) {
    const callee = n.expression;
    if (isIdentifier(callee)) {
      if (/^(i32|u32|f32|f16|bool|vec[234][iuf]?|mat[234](x[234])?f?|array)$/.test(callee.text)) {
        return true;
      }
      const carried = carriedParts(n);
      if (carried !== undefined) return carried.some((e) => provenTyped(e, depth + 1));
      const f = calleeAt(callee.text, n);
      if (f !== undefined) return writesResult(f);
      return n.arguments.length === 0 || n.arguments.some((e) => provenTyped(e, depth + 1));
    }
    if (isPropertyAccessExpression(callee)) {
      const sourceFile = n.getSourceFile();
      const m = memberOfAccess(callee, sourceFile);
      if (m === 'value') return true;
      if (m !== undefined) return callResultWritten(m, sourceFile);
      const members = identifiersNamed(sourceFile, callee.name.text)
        .map((id) => id.parent)
        .filter(
          (p): p is MemberDecl =>
            (isMethodDeclaration(p) ||
              isMethodSignatureDeclaration(p) ||
              isPropertyDeclaration(p) ||
              isPropertySignatureDeclaration(p) ||
              isGetAccessorDeclaration(p)) &&
            p.name.kind === SyntaxKind.Identifier &&
            (p.name as Identifier).text === callee.name.text,
        );
      return members.every((d) => callResultWritten(d, sourceFile));
    }
    return true;
  }
  if (isPropertyAccessExpression(n)) {
    const sourceFile = n.getSourceFile();
    const m = memberOfAccess(n, sourceFile);
    if (m === 'value') return true;
    if (m !== undefined && !isSetAccessorDeclaration(m)) return memberTyped(m, sourceFile);
    return memberNameTyped(n.name.text, sourceFile);
  }
  if (isElementAccessExpression(n)) return true;
  if (isIdentifier(n)) {
    const element = walkDeclarationOf(n.text, n);
    if (element !== undefined && isBindingElement(element)) {
      const sourceFile = n.getSourceFile();
      const m = memberOfBinding(element, sourceFile);
      if (m !== undefined && !isSetAccessorDeclaration(m)) return memberTyped(m, sourceFile);
      if (!isObjectBindingPattern(element.parent)) return true;
      const key = element.propertyName ?? element.name;
      return isIdentifier(key) || isStringLiteral(key)
        ? memberNameTyped(key.text, sourceFile)
        : false;
    }
    const d = declarationOf(n.text, n);
    if (d === undefined) return true;
    if (isParameterDeclaration(d)) return writtenTypeText(d, n.getSourceFile()) !== undefined;
    if (writtenTypeText(d, n.getSourceFile()) !== undefined) return true;
    if (isSourceFile(d.parent.parent.parent) && !(d.parent.flags & NodeFlags.Const)) {
      return false;
    }
    if (reassignedAnywhere(d) || d.initializer === undefined) return false;
    return provenTyped(d.initializer, depth + 1);
  }
  if (isPrefixUnaryExpression(n)) return provenTyped(n.operand, depth + 1);
  if (isConditionalExpression(n)) {
    return provenTyped(n.whenTrue, depth + 1) || provenTyped(n.whenFalse, depth + 1);
  }
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return provenTyped(n.left, depth + 1);
    }
    return provenTyped(n.left, depth + 1) || provenTyped(n.right, depth + 1);
  }
  return true;
}

function memberNameTyped(name: string, sourceFile: SourceFile): boolean {
  if (fileTaint(sourceFile).untypedFieldNames.has(name)) return false;
  return identifiersNamed(sourceFile, name)
    .map((id) => id.parent)
    .filter((p): p is GetAccessorDeclaration => isGetAccessorDeclaration(p))
    .every(writesResult);
}

function inferredInteger(node: Expression, depth: number): boolean {
  const n = skipParenNodes(node);
  if (depth > 16) return false;
  if (writtenBitTree(n) || kindlessSource(n, depth + 1)) return true;
  const part = (e: Expression) => writtenNumber(e) !== undefined || inferredInteger(e, depth + 1);
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every(part) && carried.some((e) => inferredInteger(e, depth + 1));
  }
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return inferredInteger(n.left, depth + 1);
    }
    const op =
      k === SyntaxKind.PlusToken ||
      k === SyntaxKind.MinusToken ||
      k === SyntaxKind.AsteriskToken ||
      k === SyntaxKind.PercentToken ||
      k === SyntaxKind.BarToken ||
      k === SyntaxKind.AmpersandToken ||
      k === SyntaxKind.CaretToken;
    return op && part(n.left) && part(n.right) && (!constantTree(n.left) || !constantTree(n.right));
  }
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      isVariableDeclaration(d) &&
      writtenTypeText(d, n.getSourceFile()) === undefined &&
      d.initializer !== undefined &&
      inferredInteger(d.initializer, depth + 1)
    );
  }
  return false;
}

export function declarationWithType(name: string, at: Node, type: string): string | undefined {
  return declaredWith(name, at, type);
}
