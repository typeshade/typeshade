// Implements: Rule 5.1, Rule 5.2 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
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
  readonly node: ts.BinaryExpression;
  readonly reads: readonly AbstractConst[];
  asked?: 'i32' | 'u32';
  anyInteger?: boolean;
}

const readByExpr = new WeakMap<Expr, AbstractConst>();
interface NodeMarks {
  readonly read: Map<ts.Node, AbstractConst>;
  readonly carried: Map<ts.Node, Carried>;
  readonly lowerings: Map<ts.Node, ReadLowering[]>;
  readonly decls: Map<ts.Node, AbstractConst>;
}
interface ReadLowering {
  type: ShaderType | null;
}
const nodeMarks = new WeakMap<ts.SourceFile, NodeMarks>();
function marksOf(node: ts.Node): NodeMarks {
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
  get: (node: ts.Node): AbstractConst | undefined => marksOf(node).read.get(node),
  has: (node: ts.Node): boolean => marksOf(node).read.has(node),
  set: (node: ts.Node, info: AbstractConst): void => void marksOf(node).read.set(node, info),
};
const byDeclName = new WeakMap<ts.SourceFile, Map<string, AbstractConst>>();
const divisionsOf = new WeakMap<ts.SourceFile, Map<ts.Node, Division>>();
const divisionByNode = new WeakMap<ts.Node, Division>();

export function abstractTreeOf(
  node: ts.Expression,
):
  | { readonly value: number; readonly integerWritten: boolean; readonly reads: AbstractConst[] }
  | undefined {
  const inner = skipParenNodes(node);
  if (ts.isNumericLiteral(inner)) {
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
  if (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.MinusToken) {
    const a = abstractTreeOf(inner.operand);
    return a === undefined ? undefined : { ...a, value: -a.value };
  }
  if (ts.isBinaryExpression(inner) && ARITH.has(inner.operatorToken.kind)) {
    const a = abstractTreeOf(inner.left);
    const b = abstractTreeOf(inner.right);
    if (a === undefined || b === undefined) return undefined;
    const k = inner.operatorToken.kind;
    const value =
      k === ts.SyntaxKind.PlusToken
        ? a.value + b.value
        : k === ts.SyntaxKind.MinusToken
          ? a.value - b.value
          : k === ts.SyntaxKind.AsteriskToken
            ? a.value * b.value
            : k === ts.SyntaxKind.SlashToken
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
  nameNode: ts.Node,
  initializer: ts.Expression,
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

const projectedAnnotations = new WeakMap<ts.SourceFile, ReadonlySet<number>>();

export function markProjectedAnnotations(
  sourceFile: ts.SourceFile,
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

export function projectedAnnotationStarts(
  sourceFile: ts.SourceFile,
): ReadonlySet<number> | undefined {
  return projectedAnnotations.get(sourceFile);
}

const projectedSpans = new WeakMap<
  ts.SourceFile,
  readonly { readonly at: number; readonly length: number }[]
>();

export function hasNoWrittenType(
  decl: { readonly type?: ts.TypeNode; readonly name: ts.Node },
  sourceFile: ts.SourceFile,
): boolean {
  return (
    decl.type === undefined ||
    projectedAnnotations.get(sourceFile)?.has(decl.name.getEnd()) === true
  );
}

export function hasNoWrittenResult(
  fn: ts.SignatureDeclaration,
  sourceFile: ts.SourceFile,
): boolean {
  if (fn.type === undefined) return true;
  const starts = projectedAnnotations.get(sourceFile);
  if (starts === undefined) return false;
  const colon = sourceFile.text.lastIndexOf(':', fn.type.getStart(sourceFile));
  return starts.has(colon);
}

export function recordModuleAbstractConst(
  sourceFile: ts.SourceFile,
  irName: string,
  info: AbstractConst,
): void {
  let table = byDeclName.get(sourceFile);
  if (table === undefined) byDeclName.set(sourceFile, (table = new Map()));
  table.set(irName, info);
}

export function resetAbstractConsts(sourceFile: ts.SourceFile): void {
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
  sourceFile: ts.SourceFile | undefined,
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
  node: ts.Node,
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

export function noteFoldedRead(node: ts.Expression, type: ShaderType): void {
  const tree = abstractTreeOf(node);
  if (tree === undefined) return;
  const integer = type.kind === 'scalar' && (type.scalar === 'i32' || type.scalar === 'u32');
  const read = integer && !tree.integerWritten ? null : type;
  for (const leaf of readLeaves(node)) settleRead(leaf, read);
}

function lowerRead(node: ts.Node, type: ShaderType): void {
  if (peeking > 0) return;
  const { lowerings } = marksOf(node);
  const seen = lowerings.get(node);
  if (seen === undefined) lowerings.set(node, [{ type }]);
  else seen.push({ type });
}

function settleRead(node: ts.Node, type: ShaderType | null): void {
  if (peeking > 0) return;
  const latest = marksOf(node).lowerings.get(node)?.at(-1);
  if (latest !== undefined) latest.type = type;
}

export function noteForcedRead(
  node: ts.Node,
  info: AbstractConst | undefined,
  type: ShaderType,
): void {
  if (info !== undefined) lowerRead(node, type);
}

function readLeaves(node: ts.Expression): ts.Node[] {
  const inner = skipParenNodes(node);
  if (readByNode.has(inner)) return [inner];
  if (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.MinusToken)
    return readLeaves(inner.operand);
  if (ts.isBinaryExpression(inner) && ARITH.has(inner.operatorToken.kind))
    return [...readLeaves(inner.left), ...readLeaves(inner.right)];
  return [];
}

export function noteF64Read(node: ts.Expression, type: ShaderType): void {
  for (const leaf of readLeaves(node)) settleRead(leaf, type);
}

export function noteCastRead(node: ts.Expression, name: string): void {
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

export function abstractConstFacts(sourceFile: ts.SourceFile): {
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
  get: (node: ts.Node): Carried | undefined => marksOf(node).carried.get(node),
  has: (node: ts.Node): boolean => marksOf(node).carried.has(node),
  set: (node: ts.Node, carried: Carried): void => void marksOf(node).carried.set(node, carried),
};
const carriedByFunction = new WeakMap<ts.SourceFile, Map<string, Carried>>();

export function markCarriedRead<E extends Expr>(
  expr: E,
  node: ts.Node,
  carried: Carried | undefined,
): E {
  if (carried !== undefined) carriedByNode.set(node, carried);
  return expr;
}

export function carriedBy(
  keyword: 'let' | 'const',
  name: string,
  initializer: ts.Expression,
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
  sourceFile: ts.SourceFile,
  irName: string,
  value: ts.Expression,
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

export function carriedByCall(sourceFile: ts.SourceFile, irName: string): Carried | undefined {
  return carriedByFunction.get(sourceFile)?.get(irName);
}

export function isIntegerWrittenRead(node: ts.Expression): boolean {
  const info = readByNode.get(skipParenNodes(node));
  return info?.integerWritten === true && !readTypes.has(info);
}

export function isAbstractRead(node: ts.Expression): boolean {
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

export function noteIntegerRead(node: ts.Expression, type: 'i32' | 'u32'): void {
  const tree = abstractTreeOf(node);
  if (tree === undefined || !tree.integerWritten) return;
  for (const read of tree.reads) {
    for (const info of withSources(read)) info.integerReads.push({ type, node });
  }
  for (const leaf of readLeaves(node)) settleRead(leaf, type === 'u32' ? u32T : i32T);
}

function holds(node: ts.Node, inner: ts.Node): boolean {
  for (let at: ts.Node | undefined = inner; at !== undefined; at = at.parent) {
    if (at === node) return true;
  }
  return false;
}

export function noteIntegerContext(
  node: ts.Expression,
  type: 'i32' | 'u32',
  anyInteger = false,
): void {
  const visit = (n: ts.Node): void => {
    const division = divisionByNode.get(n);
    if (division !== undefined && division.asked === undefined) {
      division.asked = type;
      division.anyInteger = anyInteger;
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
}

const CASTS: ReadonlySet<string> = new Set(['f32', 'f64', 'i32', 'u32', 'bool']);

export function originOf(
  node: ts.Expression,
  isBuiltin: (name: string) => boolean,
): Origin | undefined {
  const inner = skipParenNodes(node);
  if (ts.isNumericLiteral(inner)) return { reaches: [], float: !integerWrittenLiteral(inner) };
  const read = readByNode.get(inner);
  if (read !== undefined) return { reaches: [read], float: !read.integerWritten };
  const carried = carriedByNode.get(inner);
  if (carried !== undefined) return { reaches: carried.reaches, float: carried.float };
  if (
    ts.isAsExpression(inner) ||
    ts.isSatisfiesExpression(inner) ||
    ts.isTypeAssertionExpression(inner) ||
    ts.isNonNullExpression(inner)
  ) {
    return originOf(inner.expression, isBuiltin);
  }
  if (
    ts.isPrefixUnaryExpression(inner) &&
    (inner.operator === ts.SyntaxKind.MinusToken || inner.operator === ts.SyntaxKind.PlusToken)
  ) {
    return originOf(inner.operand, isBuiltin);
  }
  const all = (parts: readonly ts.Expression[]): Origin | undefined => {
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
    ts.isBinaryExpression(inner) &&
    (ARITH.has(inner.operatorToken.kind) ||
      BITWISE.has(inner.operatorToken.kind) ||
      inner.operatorToken.kind === ts.SyntaxKind.AsteriskAsteriskToken)
  ) {
    return all([inner.left, inner.right]);
  }
  if (ts.isConditionalExpression(inner)) return all([inner.whenTrue, inner.whenFalse]);
  if (ts.isPropertyAccessExpression(inner)) {
    return ts.isIdentifier(inner.expression) && inner.expression.text === 'Math'
      ? undefined
      : originOf(inner.expression, isBuiltin);
  }
  if (ts.isElementAccessExpression(inner)) return originOf(inner.expression, isBuiltin);
  if (ts.isCallExpression(inner) && isTypedConstructor(inner)) return undefined;
  if (ts.isCallExpression(inner) && inner.arguments.length > 0) {
    const callee = inner.expression;
    const builtin =
      (ts.isIdentifier(callee) && !CASTS.has(callee.text) && isBuiltin(callee.text)) ||
      (ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === 'Math');
    if (builtin) {
      const select = ts.isIdentifier(callee) && callee.text === 'select';
      return all(select ? inner.arguments.slice(0, 2) : [...inner.arguments]);
    }
  }
  return undefined;
}

export function hasOrigin(node: ts.Expression, isBuiltin: (name: string) => boolean): boolean {
  return (originOf(node, isBuiltin)?.reaches.length ?? 0) > 0;
}

export function noteAbstractDivision(
  node: ts.BinaryExpression,
  sourceFile: ts.SourceFile,
  isBuiltin: (name: string) => boolean,
): void {
  const k = node.operatorToken.kind;
  if (k !== ts.SyntaxKind.SlashToken && k !== ts.SyntaxKind.SlashEqualsToken) return;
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

function originLeaves(node: ts.Node): ts.Node[] {
  const out: ts.Node[] = [];
  const visit = (n: ts.Node): void => {
    if (readByNode.has(n) || (carriedByNode.get(n)?.reaches.length ?? 0) > 0) out.push(n);
    else ts.forEachChild(n, visit);
  };
  visit(node);
  return out;
}

function withOriginsConverted(
  node: ts.Node,
  type: string,
  sourceFile: ts.SourceFile,
  raw = false,
): string {
  const range = (a: number, b: number) =>
    raw ? sourceFile.text.slice(a, b) : writtenRange(sourceFile, a, b);
  const text = (n: ts.Node) => (raw ? n.getText(sourceFile) : writtenText(n));
  const start = node.getStart(sourceFile);
  let out = '';
  let at = start;
  for (const n of originUnits(node, type)) {
    out += range(at, n.getStart(sourceFile));
    out += `${type}(${text(ts.isParenthesizedExpression(n) ? n.expression : n)})`;
    at = n.getEnd();
  }
  return (out + range(at, node.getEnd())).replace(/\s+/g, ' ');
}

function originUnits(node: ts.Node, type: string): ts.Node[] {
  const wrapped = new Set<ts.Node>();
  const float = type === 'f32' || type === 'f64';
  for (const leaf of originLeaves(node)) {
    if (float && inIntegerSlot(leaf, node)) continue;
    let at: ts.Node = leaf;
    if (type === 'f32' || type === 'f64') {
      for (
        let up: ts.Node | undefined = leaf.parent;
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
        ts.isParenthesizedExpression(paren) &&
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
    readonly node: ts.BinaryExpression;
    readonly asked?: 'i32' | 'u32';
    readonly anyInteger?: boolean;
  },
  sourceFile: ts.SourceFile,
): DivisionEdit[] {
  const variable =
    division.node.operatorToken.kind === ts.SyntaxKind.SlashEqualsToken
      ? carriedByNode.get(skipParenNodes(division.node.left))?.variable
      : undefined;
  return buildDivisionEdits(info, read, division, sourceFile, variable, (type) =>
    convertedEdit(division.node, type, sourceFile),
  );
}

function readerWithin(read: ts.Node, division: ts.Node): ts.Node | undefined {
  if (!holds(division, read) || read === division) return undefined;
  for (let at = read.parent; at !== undefined && at !== division; at = at.parent) {
    if (ts.isBinaryExpression(at) || ts.isPrefixUnaryExpression(at)) return at;
  }
  return undefined;
}

function divisionSentence(
  info: AbstractConst,
  read: { readonly type: 'i32' | 'u32'; readonly node?: ts.Node },
  node: ts.BinaryExpression,
  edit: DivisionEdit | null,
  sourceFile: ts.SourceFile,
  allowed?: readonly string[],
): string {
  const reader = read.node === undefined ? undefined : readerWithin(read.node, node);
  const where =
    reader === undefined
      ? ANOTHER_READ
      : `where "${writtenText(reader).replace(/\s+/g, ' ')}" reads it, and no operand of`;
  const written = writtenText(node).replace(/\s+/g, ' ');
  const direct = originLeaves(node).find((leaf) => readByNode.get(leaf as ts.Expression) === info);
  const subject = direct !== undefined ? writtenText(direct) : info.name;
  const operator = node.operatorToken.getText(sourceFile);
  const what =
    info.openCounter === true
      ? `"${subject}" is the counter of a "for" that is not counted, and no use gives it a ` +
        `type. No operand of`
      : `"${subject}" is ${read.type === 'u32' ? 'a u32' : 'an i32'} ${where}`;
  let remedy: string;
  if (edit !== null) remedy = `Write "${edit.text}" for the ${edit.kind} division.`;
  else if (node.operatorToken.kind === ts.SyntaxKind.SlashEqualsToken) {
    const name =
      carriedByNode.get(skipParenNodes(node.left))?.variable?.name ?? writtenText(node.left);
    const types = [...(allowed ?? ['i32', 'u32', 'f32'])];
    const list =
      types.length <= 1 ? (types[0] ?? '') : `${types.slice(0, -1).join(', ')} or ${types.at(-1)!}`;
    remedy = `Declare "${name}" with ${list} to choose the division.`;
  } else {
    remedy = genericDivisionRemedy(
      originUnits(node, 'f32').map((n) =>
        writtenText(ts.isParenthesizedExpression(n) ? n.expression : n).replace(/\s+/g, ' '),
      ),
      allowed,
      { node, constant: true },
    );
  }
  return `${what} "${written}" has a declared type, so the "${operator}" ${NO_DIVISION}. ${remedy}`;
}

function convertedEdit(
  node: ts.BinaryExpression,
  type: string,
  sourceFile: ts.SourceFile,
): DivisionEdit {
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
    readonly node: ts.BinaryExpression;
    readonly asked?: 'i32' | 'u32';
    readonly anyInteger?: boolean;
  },
  sourceFile: ts.SourceFile,
): string {
  const edit = divisionEdits(info, read, division, sourceFile)[0]!;
  return divisionSentence(info, read, division.node, edit, sourceFile);
}

export {
  noteWrittenDivision,
  noteWrittenDivisionRead,
} from './abstract-const/written-divisions.js';

const quotientReadsOf = new WeakMap<ts.SourceFile, ts.Node[]>();

export function noteQuotientRead(node: ts.Node): void {
  const sourceFile = node.getSourceFile();
  let reads = quotientReadsOf.get(sourceFile);
  if (reads === undefined) quotientReadsOf.set(sourceFile, (reads = []));
  reads.push(node);
}

export interface CheckedRefusal {
  readonly node: ts.Node;
  readonly peer: () => string | undefined;
  readonly edit: (type: 'f32' | 'i32' | 'u32') => string;
  readonly current: () => TsCompilerDiagnostic | undefined;
  readonly restate: (edit: string | null, allowed?: readonly string[]) => void;
}

const checkedRefusalsOf = new WeakMap<ts.SourceFile, CheckedRefusal[]>();

export function noteCheckedRefusal(sourceFile: ts.SourceFile, refusal: CheckedRefusal): void {
  let list = checkedRefusalsOf.get(sourceFile);
  if (list === undefined) checkedRefusalsOf.set(sourceFile, (list = []));
  list.push(refusal);
}

const zeroDivisions = new WeakSet<ts.Node>();

export function noteZeroDivision(node: ts.Node): void {
  zeroDivisions.add(node);
}

export function reportAbstractDivisions(
  sourceFile: ts.SourceFile,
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
  const batch: { node: ts.Node; peer?: Scalar; build: (cx: FlowContext) => BatchItem }[] = [];
  const replace = (from: TsCompilerDiagnostic, to: TsCompilerDiagnostic): TsCompilerDiagnostic => {
    const i = diagnostics.indexOf(from);
    if (i >= 0) diagnostics[i] = to;
    return to;
  };
  const dropRepeats = (node: ts.Node): void => {
    const [start, end] = [node.getStart(sourceFile), node.getEnd()];
    for (let i = diagnostics.length - 1; i >= 0; i--) {
      const d = diagnostics[i]!;
      if (
        d.code === TS_CODES.TYPE_MISMATCH &&
        d.category === 'error' &&
        d.start <= start &&
        d.start + d.length >= end &&
        !d.message.includes(NO_DIVISION)
      ) {
        diagnostics.splice(i, 1);
      }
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
        if (node.operatorToken.kind === ts.SyntaxKind.SlashEqualsToken) {
          const variable = carriedByNode.get(skipParenNodes(node.left))?.variable;
          const change =
            variable === undefined
              ? undefined
              : declarationChange(variable.name, node.left, variable.type);
          const decl = variable === undefined ? undefined : declarationOf(variable.name, node.left);
          const use =
            decl !== undefined && ts.isVariableDeclaration(decl) && decl.initializer !== undefined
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
    const assign = node.operatorToken.kind === ts.SyntaxKind.SlashEqualsToken;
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
            !ts.isVariableDeclaration(decl) ||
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
    const edit = named.groups!.edit!;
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

function isTreeOperand(e: ts.Expression): boolean {
  const n = skipParenNodes(e);
  if (writtenBitTree(n) || kindlessSource(n)) return true;
  if (!ts.isIdentifier(n)) return false;
  const d = declarationOf(n.text, n);
  return (
    d !== undefined &&
    ts.isVariableDeclaration(d) &&
    writtenTypeText(d, n.getSourceFile()) === undefined &&
    d.initializer !== undefined &&
    !reassignedAnywhere(d) &&
    (writtenBitTree(d.initializer) || constantBitRoot(d.initializer))
  );
}

function constantBitRoot(e: ts.Expression): boolean {
  const n = skipParenNodes(e);
  if (ts.isPrefixUnaryExpression(n)) {
    return n.operator === ts.SyntaxKind.TildeToken && constNumber(n.operand) !== undefined;
  }
  if (!ts.isBinaryExpression(n)) return false;
  const k = n.operatorToken.kind;
  return BITWISE.has(k) && constNumber(n) !== undefined;
}

function writtenTypeText(
  decl: { readonly type?: ts.TypeNode; readonly name: ts.Node },
  sourceFile: ts.SourceFile,
): string | undefined {
  return hasNoWrittenType(decl, sourceFile) ? undefined : decl.type!.getText(sourceFile);
}

function writtenResultText(
  fn: ts.SignatureDeclaration,
  sourceFile: ts.SourceFile,
): string | undefined {
  return hasNoWrittenResult(fn, sourceFile) ? undefined : fn.type!.getText(sourceFile);
}

function scalarOfType(t: ShaderType | undefined): Scalar | undefined {
  if (t === undefined) return undefined;
  const s = t.kind === 'scalar' ? t.scalar : t.kind === 'vec' ? t.elem : undefined;
  return s === 'f32' || s === 'i32' || s === 'u32' ? s : undefined;
}

function declarationOf(
  name: string,
  at: ts.Node,
): ts.ParameterDeclaration | ts.VariableDeclaration | undefined {
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) {
      for (const p of n.parameters) {
        if (ts.isIdentifier(p.name) && p.name.text === name) return p;
      }
    }
    if (ts.isBlock(n) || ts.isSourceFile(n)) {
      for (const st of n.statements) {
        if (st.pos >= at.pos) break;
        if (!ts.isVariableStatement(st)) continue;
        for (const d of st.declarationList.declarations) {
          if (ts.isIdentifier(d.name) && d.name.text === name) return d;
        }
      }
    }
  }
  return undefined;
}

function functionNamed(
  sourceFile: ts.SourceFile,
  name: string,
): ts.FunctionDeclaration | undefined {
  for (const st of sourceFile.statements) {
    if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
  }
  return undefined;
}

function propertyScalar(sourceFile: ts.SourceFile, name: string): Scalar | undefined {
  let found: Scalar | undefined;
  for (const id of identifiersNamed(sourceFile, name)) {
    const d = id.parent;
    if (!(ts.isPropertyDeclaration(d) || ts.isPropertySignature(d)) || d.name !== id) continue;
    const written = writtenTypeText(d, sourceFile);
    const s = written === undefined ? undefined : scalarOfTypeText(written);
    if (s === undefined || (found !== undefined && found !== s)) return undefined;
    found = s;
  }
  return found;
}

const ARITHMETIC = new Set([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
]);

const SHIFTS = new Set([
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
]);

interface FlowContext {
  readonly sourceFile: ts.SourceFile;
  readonly refused: ReadonlySet<ts.Node>;
  readonly tainted: Map<ts.Node, boolean>;
  readonly reached: ts.Node[];
}

function holdsRefused(e: ts.Node, cx: FlowContext): boolean {
  let found = false;
  const visit = (k: ts.Node): void => {
    if (found) return;
    if (cx.refused.has(k)) {
      found = true;
      return;
    }
    if (ts.isIdentifier(k)) {
      const d = declarationOf(k.text, k);
      if (
        d !== undefined &&
        ts.isVariableDeclaration(d) &&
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
    ts.forEachChild(k, visit);
  };
  visit(e);
  return found;
}

function peerScalar(e: ts.Expression, cx: FlowContext, depth = 0): Scalar | undefined {
  if (depth > 64) return undefined;
  if (ts.isParenthesizedExpression(e)) return peerScalar(e.expression, cx, depth + 1);
  if (ts.isNumericLiteral(e)) return /[.eE]/.test(e.text) ? 'f32' : undefined;
  if (ts.isIdentifier(e)) {
    const d = declarationOf(e.text, e);
    const written = d === undefined ? undefined : writtenTypeText(d, cx.sourceFile);
    if (written !== undefined) return scalarOfTypeText(written);
  }
  if (holdsRefused(e, cx)) return undefined;
  const lowered = scalarOfType(loweredTypeOf(cx.sourceFile, e));
  if (lowered !== undefined) return lowered;
  if (ts.isIdentifier(e)) {
    const d = declarationOf(e.text, e);
    if (d !== undefined && ts.isVariableDeclaration(d) && d.initializer !== undefined) {
      return peerScalar(d.initializer, cx, depth + 1);
    }
    return undefined;
  }
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression)) {
    const callee = e.expression.text;
    const own = scalarOfTypeText(callee);
    if (own !== undefined) return own;
    const f = functionNamed(cx.sourceFile, callee);
    const result = f === undefined ? undefined : writtenResultText(f, cx.sourceFile);
    return result === undefined ? undefined : scalarOfTypeText(result);
  }
  if (ts.isNewExpression(e) && ts.isIdentifier(e.expression)) {
    return scalarOfTypeText(e.expression.text);
  }
  if (ts.isPropertyAccessExpression(e)) {
    if (/^[xyzwrgba]{1,4}$/.test(e.name.text)) return peerScalar(e.expression, cx, depth + 1);
    return propertyScalar(cx.sourceFile, e.name.text);
  }
  if (ts.isElementAccessExpression(e)) return peerScalar(e.expression, cx, depth + 1);
  if (ts.isPrefixUnaryExpression(e)) return peerScalar(e.operand, cx, depth + 1);
  if (
    ts.isBinaryExpression(e) &&
    (ARITHMETIC.has(e.operatorToken.kind) || BITWISE.has(e.operatorToken.kind))
  ) {
    return peerScalar(e.left, cx, depth + 1) ?? peerScalar(e.right, cx, depth + 1);
  }
  return undefined;
}

type Asked = Scalar | 'int' | 'opaque';

function flowScalars(
  e: ts.Expression,
  cx: FlowContext,
  out: Set<Asked>,
  seen: Set<ts.Node>,
  depth = 0,
): void {
  if (depth > 256) return void out.add('opaque');
  let n: ts.Expression = e;
  while (ts.isParenthesizedExpression(n.parent)) n = n.parent;
  const p = n.parent;
  cx.reached.push(p);
  const add = (s: Asked | undefined) => {
    if (s !== undefined) out.add(s);
  };
  const on = (next: ts.Expression) => flowScalars(next, cx, out, seen, depth + 1);
  if (ts.isVariableDeclaration(p) && p.initializer === n) {
    const declared = writtenTypeText(p, cx.sourceFile);
    if (declared !== undefined) return add(scalarOfTypeText(declared));
    if (!ts.isIdentifier(p.name) || seen.has(p)) return;
    seen.add(p);
    if (exportedConstant(p)) return add('f32');
    const name = p.name.text;
    for (const k of identifiersNamed(cx.sourceFile, name)) {
      if (k.pos < p.end) continue;
      const parent = k.parent;
      const named =
        (ts.isPropertyAccessExpression(parent) && parent.name === k) ||
        (ts.isVariableDeclaration(parent) && parent.name === k) ||
        ts.isParameter(parent) ||
        (ts.isPropertyAssignment(parent) && parent.name === k);
      if (!named && declarationOf(name, k) === p) on(k);
    }
    return;
  }
  if (ts.isReturnStatement(p)) {
    let f: ts.Node = p;
    while (!ts.isFunctionLike(f) && f.parent !== undefined) f = f.parent;
    if (!ts.isFunctionLike(f)) return add('opaque');
    const result = writtenResultText(f, cx.sourceFile);
    if (result !== undefined) return add(scalarOfTypeText(result));
    if (f.typeParameters !== undefined && f.typeParameters.length > 0) return add('opaque');
    if (exportedFunction(f, cx.sourceFile)) return add('f32');
    if (!ts.isFunctionDeclaration(f) || f.name === undefined) return add('opaque');
    if (seen.has(f)) return;
    seen.add(f);
    for (const id of identifiersNamed(cx.sourceFile, f.name.text)) {
      if (!ts.isCallExpression(id.parent) || id.parent.expression !== id) continue;
      if (programFileOf(id) !== programFileOf(f)) add('f32');
      else on(id.parent);
    }
    return;
  }
  if (ts.isArrowFunction(p) && p.body === n) return add('opaque');
  if (ts.isCallExpression(p) && p.expression !== n && ts.isIdentifier(p.expression)) {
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
  if (ts.isBinaryExpression(p)) {
    const op = p.operatorToken.kind;
    if (
      op === ts.SyntaxKind.EqualsToken ||
      (op >= ts.SyntaxKind.FirstCompoundAssignment && op <= ts.SyntaxKind.LastCompoundAssignment)
    ) {
      if (p.right === n) add(peerScalar(p.left, cx));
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
  if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return add('int');
  if (ts.isPropertyAssignment(p) && p.initializer === n && ts.isIdentifier(p.name)) {
    return add(propertyScalar(cx.sourceFile, p.name.text) ?? 'opaque');
  }
  if (ts.isPrefixUnaryExpression(p)) {
    if (p.operator === ts.SyntaxKind.TildeToken) add('int');
    return on(p);
  }
  if (ts.isConditionalExpression(p) && p.condition !== n) {
    add(peerScalar(p.whenTrue === n ? p.whenFalse : p.whenTrue, cx));
    return on(p);
  }
}

export function exportedConstant(d: ts.VariableDeclaration): boolean {
  const statement = d.parent.parent;
  if (!ts.isVariableStatement(statement) || !ts.isSourceFile(statement.parent)) return false;
  return (
    statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true ||
    programFileOf(d) !== 0 ||
    (ts.isIdentifier(d.name) && exportedInProgram.get(statement.parent)?.has(d.name.text) === true)
  );
}

const exportedInProgram = new WeakMap<ts.SourceFile, ReadonlySet<string>>();

export function exportedConstantNames(sourceFile: ts.SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  for (const st of sourceFile.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && exportedConstant(d)) out.add(d.name.text);
    }
  }
  return out;
}

export function markExportedConstants(edited: ts.SourceFile, names: ReadonlySet<string>): void {
  if (names.size > 0) exportedInProgram.set(edited, names);
}

function exportedFunction(f: ts.SignatureDeclaration, sourceFile: ts.SourceFile): boolean {
  if (ts.getCombinedModifierFlags(f as ts.Declaration) & ts.ModifierFlags.Export) return true;
  if (!ts.isFunctionDeclaration(f) || f.name === undefined) return false;
  const name = f.name.text;
  for (const st of sourceFile.statements) {
    if (!ts.isExportDeclaration(st) || st.moduleSpecifier !== undefined) continue;
    const clause = st.exportClause;
    if (clause === undefined || !ts.isNamedExports(clause)) continue;
    for (const spec of clause.elements) {
      if ((spec.propertyName ?? spec.name).getText(sourceFile) === name) return true;
    }
  }
  return false;
}

function typesFromUse(
  node: ts.Node,
  peer: Scalar | undefined,
  cx: FlowContext,
): { first: Scalar; second: Scalar; conflict: boolean; allowed: readonly Scalar[] } {
  if (peer !== undefined) {
    cx.reached.push(node);
    return { first: peer, second: peer, conflict: false, allowed: [peer] };
  }
  const asked = new Set<Asked>();
  flowScalars(node as ts.Expression, cx, asked, new Set());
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

const constNumber = (node: ts.Expression): number | undefined =>
  constantValue(node, (id) => untypedConstant(id)?.initializer);

function containsTree(node: ts.Node): boolean {
  if (ts.isExpression(node) && (writtenBitTree(node) || kindlessSource(node))) return true;
  return ts.forEachChild(node, (c) => (containsTree(c) ? true : undefined)) === true;
}

export function wrapsCannotChoose(
  at: ts.Expression,
  allowed: readonly string[],
  constant = false,
): boolean {
  const offers = (t: string) => allowed.some((a) => a === t || (t === 'f32' && a === 'f32(i32'));
  if (allowed.length === 0) return true;
  let node: ts.Expression = at;
  let negated = false;
  while (
    ts.isParenthesizedExpression(node) ||
    (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken)
  ) {
    if (ts.isPrefixUnaryExpression(node)) {
      negated = true;
      node = node.operand;
    } else node = node.expression;
  }
  if (!ts.isBinaryExpression(node)) return false;
  if (negated && offers('u32')) return true;
  const outward = (n: ts.Node): ts.Node => {
    let u = n;
    while (ts.isParenthesizedExpression(u.parent)) u = u.parent;
    return u;
  };
  let use = outward(at);
  let p = use.parent;
  if (ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.MinusToken) {
    if (offers('u32')) return true;
    use = outward(p);
    p = use.parent;
  }
  const bits = [
    ts.SyntaxKind.BarToken,
    ts.SyntaxKind.AmpersandToken,
    ts.SyntaxKind.CaretToken,
    ts.SyntaxKind.LessThanLessThanToken,
    ts.SyntaxKind.GreaterThanGreaterThanToken,
    ts.SyntaxKind.BarEqualsToken,
    ts.SyntaxKind.AmpersandEqualsToken,
    ts.SyntaxKind.CaretEqualsToken,
  ];
  if (
    offers('f32') &&
    ((ts.isBinaryExpression(p) && bits.includes(p.operatorToken.kind)) ||
      (ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.TildeToken))
  ) {
    return true;
  }
  if (
    (offers('i32') || offers('u32')) &&
    ts.isBinaryExpression(p) &&
    p.right === use &&
    [
      ts.SyntaxKind.SlashToken,
      ts.SyntaxKind.PercentToken,
      ts.SyntaxKind.SlashEqualsToken,
      ts.SyntaxKind.PercentEqualsToken,
    ].includes(p.operatorToken.kind)
  ) {
    const a = constNumber(node.left);
    const b = constNumber(node.right);
    if (a !== undefined && b !== undefined && b !== 0 && Math.trunc(a / b) === 0) return true;
  }
  if (!constant) return false;
  const divisor = skipParenNodes(node.right);
  const readsConstant = (x: ts.Node): boolean =>
    (ts.isIdentifier(x) && untypedConstant(x) !== undefined) ||
    ts.forEachChild(x, (c) => (readsConstant(c) ? true : undefined)) === true;
  return !ts.isIdentifier(divisor) && containsTree(divisor) && readsConstant(divisor);
}

export function genericDivisionRemedy(
  subjects: readonly string[],
  allowed: readonly string[] = ALL_SCALARS,
  division?: { readonly node: ts.Expression; readonly constant?: boolean },
): string {
  if (division !== undefined && wrapsCannotChoose(division.node, allowed, division.constant)) {
    return NO_WRAP_REMEDY;
  }
  const forms = allowed.map((t) => (t === 'f32(i32' ? 'f32(i32(…))' : `${t}(…)`));
  const list =
    forms.length <= 1 ? (forms[0] ?? '') : `${forms.slice(0, -1).join(', ')} or ${forms.at(-1)!}`;
  return `Write ${list} around ${wrapList(subjects)} to choose the division.`;
}

function declarationChange(name: string, at: ts.Node, type: string): SourceChange | undefined {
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

export function twoReadingsOf(node: ts.Expression, single = false): TwoReadings | undefined {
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

export function besideI32Readings(arg: ts.Expression, callee: string): TwoReadings | undefined {
  const own = twoReadingsOf(arg);
  if (own?.unproven === true || callee !== 'abs') return own?.unproven === true ? own : undefined;
  return provesI32Minimum(arg, READS)
    ? { u32: NaN, ts: NaN, unproven: true, noEdit: true }
    : undefined;
}

const READS = { readingsFrom, constNumber, declarationOf, writtenTypeText, reassignedAnywhere };

export function assignedReadings(
  node: ts.Expression,
  depth = 0,
): { readonly u32: number; readonly ts: number } | undefined {
  const direct = twoReadingsOf(node);
  if (direct !== undefined || depth > 16) return direct;
  const n = skipParenNodes(node);
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    const carries =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.BarToken ||
      k === ts.SyntaxKind.AmpersandToken ||
      k === ts.SyntaxKind.CaretToken ||
      k === ts.SyntaxKind.LessThanLessThanToken;
    return carries
      ? (assignedReadings(n.left, depth + 1) ?? assignedReadings(n.right, depth + 1))
      : undefined;
  }
  if (
    ts.isPrefixUnaryExpression(n) &&
    (n.operator === ts.SyntaxKind.MinusToken || n.operator === ts.SyntaxKind.TildeToken)
  ) {
    return assignedReadings(n.operand, depth + 1);
  }
  if (ts.isConditionalExpression(n)) {
    return assignedReadings(n.whenTrue, depth + 1) ?? assignedReadings(n.whenFalse, depth + 1);
  }
  if (
    ts.isCallExpression(n) &&
    ts.isIdentifier(n.expression) &&
    n.expression.text === 'select' &&
    n.arguments.length === 3
  ) {
    return (
      assignedReadings(n.arguments[0]!, depth + 1) ?? assignedReadings(n.arguments[1]!, depth + 1)
    );
  }
  return undefined;
}

const constantOf = (id: ts.Identifier): readonly [ts.Expression, boolean] | undefined => {
  const d = declarationOf(id.text, id);
  if (d === undefined || !ts.isVariableDeclaration(d) || !(d.parent.flags & ts.NodeFlags.Const))
    return undefined;
  return d.initializer && [d.initializer, writtenTypeText(d, id.getSourceFile()) !== undefined];
};

function untypedConstant(node: ts.Expression): ts.VariableDeclaration | undefined {
  const n = skipParenNodes(node);
  if (!ts.isIdentifier(n)) return undefined;
  const d = declarationOf(n.text, n);
  if (d === undefined || !ts.isVariableDeclaration(d)) return undefined;
  const list = d.parent;
  return ts.isVariableDeclarationList(list) &&
    (list.flags & ts.NodeFlags.Const) !== 0 &&
    writtenTypeText(d, n.getSourceFile()) === undefined
    ? d
    : undefined;
}

export function declaredWithoutType(id: ts.Identifier): boolean {
  const d = declarationOf(id.text, id);
  return (
    d !== undefined &&
    ts.isVariableDeclaration(d) &&
    writtenTypeText(d, id.getSourceFile()) === undefined
  );
}

function typedNode(node: ts.Expression): boolean {
  const n = skipParenNodes(node);
  if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
    return /^(i32|u32|f32|vec[234][iuf]?)$/.test(n.expression.text);
  }
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return d !== undefined && writtenTypeText(d, n.getSourceFile()) !== undefined;
  }
  return false;
}

function walkDeclarationOf(name: string, at: ts.Node): WalkDeclaration | undefined {
  const inName = (
    d: ts.VariableDeclaration | ts.ParameterDeclaration,
  ): WalkDeclaration | undefined => {
    if (ts.isIdentifier(d.name)) return d.name.text === name ? d : undefined;
    const find = (p: ts.BindingName): ts.BindingElement | undefined => {
      if (ts.isIdentifier(p)) return undefined;
      for (const e of p.elements) {
        if (ts.isOmittedExpression(e)) continue;
        if (ts.isIdentifier(e.name)) {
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
  const fromList = (list: ts.Node | undefined): WalkDeclaration | undefined => {
    if (list === undefined || !ts.isVariableDeclarationList(list)) return undefined;
    for (const d of list.declarations) {
      const found = inName(d);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) {
      for (const p of n.parameters) {
        const found = inName(p);
        if (found !== undefined) return found;
      }
    }
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isCaseOrDefaultClause(n)) {
      for (const st of n.statements) {
        const d = ts.isVariableStatement(st) ? fromList(st.declarationList) : undefined;
        if (d !== undefined) return d;
      }
    }
    if (ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) {
      const d = fromList(n.initializer);
      if (d !== undefined) return d;
    }
    if (ts.isCatchClause(n) && n.variableDeclaration !== undefined) {
      const d = inName(n.variableDeclaration);
      if (d !== undefined) return d;
    }
  }
  return undefined;
}

type WalkDeclaration = ts.ParameterDeclaration | ts.VariableDeclaration | ts.BindingElement;

interface FileNames {
  readonly accessors: Set<string>;
  readonly members: Set<string>;
  readonly typed: Set<string>;
}
const fileNamesOf = new WeakMap<ts.SourceFile, FileNames>();
function fileNames(sourceFile: ts.SourceFile): FileNames {
  let names = fileNamesOf.get(sourceFile);
  if (names !== undefined) return names;
  names = { accessors: new Set(), members: new Set(), typed: new Set() };
  const visit = (n: ts.Node): void => {
    if (
      (ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n)) &&
      ts.isIdentifier(n.name)
    ) {
      names!.accessors.add(n.name.text);
    } else if (
      (ts.isPropertyDeclaration(n) || ts.isPropertySignature(n) || ts.isMethodDeclaration(n)) &&
      ts.isIdentifier(n.name)
    ) {
      names!.members.add(n.name.text);
      if (!ts.isMethodDeclaration(n) && fieldTypeWritten(n, sourceFile)) {
        names!.typed.add(n.name.text);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  fileNamesOf.set(sourceFile, names);
  return names;
}

type MemberDecl =
  | ts.PropertyDeclaration
  | ts.PropertySignature
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration
  | ts.MethodDeclaration
  | ts.MethodSignature
  | ts.ParameterDeclaration;

type MemberOwner =
  | { readonly cls: ts.ClassLikeDeclaration | ts.InterfaceDeclaration; readonly static: boolean }
  | 'value';

interface FileClasses {
  readonly subclasses: Map<ts.Node, ts.ClassLikeDeclaration[]>;
}
const fileClassesOf = new WeakMap<ts.SourceFile, FileClasses>();
function fileClasses(sourceFile: ts.SourceFile): FileClasses {
  let found = fileClassesOf.get(sourceFile);
  if (found !== undefined) return found;
  const classes: FileClasses = { subclasses: new Map() };
  const all: ts.ClassLikeDeclaration[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isClassDeclaration(n) || ts.isClassExpression(n)) all.push(n);
    ts.forEachChild(n, visit);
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

function nameAt(name: string, at: ts.Node, space: 'type' | 'value'): ts.Node | null | undefined {
  const binds = (d: ts.Node): boolean =>
    space === 'type'
      ? ts.isClassDeclaration(d) ||
        ts.isInterfaceDeclaration(d) ||
        ts.isTypeAliasDeclaration(d) ||
        ts.isEnumDeclaration(d) ||
        ts.isModuleDeclaration(d)
      : ts.isClassDeclaration(d) ||
        ts.isFunctionDeclaration(d) ||
        ts.isEnumDeclaration(d) ||
        ts.isModuleDeclaration(d);
  const named = (d: ts.Node): boolean => {
    const n = (d as { readonly name?: ts.Node }).name;
    return n !== undefined && ts.isIdentifier(n) && n.text === name;
  };
  const bindsIn = (b: ts.BindingName): boolean =>
    ts.isIdentifier(b)
      ? b.text === name
      : b.elements.some((e) => !ts.isOmittedExpression(e) && bindsIn(e.name));
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (space === 'type') {
      const params = (n as { readonly typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> })
        .typeParameters;
      const tp = params?.find((p) => p.name.text === name);
      if (tp !== undefined) return tp;
    } else {
      if (ts.isFunctionLike(n)) {
        for (const p of n.parameters) {
          if (bindsIn(p.name)) return p;
        }
      }
      if (ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) {
        const list = n.initializer;
        if (list !== undefined && ts.isVariableDeclarationList(list)) {
          const d = list.declarations.find((x) => bindsIn(x.name));
          if (d !== undefined) return d;
        }
      }
      if (ts.isCatchClause(n) && n.variableDeclaration !== undefined) {
        if (bindsIn(n.variableDeclaration.name)) return n.variableDeclaration;
      }
    }
    if (ts.isClassExpression(n) && named(n)) return n;
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isCaseOrDefaultClause(n)) {
      const found: ts.Node[] = [];
      for (const st of n.statements) {
        if (binds(st) && named(st)) found.push(st);
        if (space === 'value' && ts.isVariableStatement(st)) {
          for (const d of st.declarationList.declarations) {
            if (bindsIn(d.name)) found.push(d);
          }
        }
        if (ts.isImportDeclaration(st)) found.push(st);
      }
      const own = found.filter((d) => !ts.isImportDeclaration(d));
      if (own.length > 1) return null;
      if (own.length === 1) return own[0];
      if (found.length > 0) return null;
    }
  }
  return undefined;
}

function classAt(name: string, at: ts.Node): ts.ClassLikeDeclaration | undefined {
  const d = nameAt(name, at, 'value');
  return d !== null && d !== undefined && (ts.isClassDeclaration(d) || ts.isClassExpression(d))
    ? d
    : undefined;
}

function baseClassOf(c: ts.ClassLikeDeclaration): ts.ClassLikeDeclaration | undefined {
  const e = c.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
  if (e === undefined || !ts.isIdentifier(e.expression)) return undefined;
  return classAt(e.expression.text, e.expression);
}

const VALUE_TYPE = /^(f32|f16|f64|i32|u32|bool|vec[234][fiuh]?|mat[234](x[234])?[fh]?|array)$/;

function ownerOfType(
  type: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  depth = 0,
): MemberOwner | undefined {
  if (
    depth > 8 ||
    type === undefined ||
    !ts.isTypeReferenceNode(type) ||
    !ts.isIdentifier(type.typeName)
  ) {
    return undefined;
  }
  const name = type.typeName.text;
  const d = nameAt(name, type, 'type');
  if (d === null) return undefined;
  if (d === undefined) return VALUE_TYPE.test(name) ? 'value' : undefined;
  if (ts.isClassDeclaration(d) || ts.isClassExpression(d) || ts.isInterfaceDeclaration(d)) {
    return { cls: d, static: false };
  }
  if (ts.isTypeParameterDeclaration(d)) return undefined;
  if (ts.isTypeAliasDeclaration(d)) return ownerOfType(d.type, sourceFile, depth + 1);
  return undefined;
}

function isStaticMember(m: ts.Node): boolean {
  return (
    ts.canHaveModifiers(m) &&
    (ts.getModifiers(m) ?? []).some((k) => k.kind === ts.SyntaxKind.StaticKeyword)
  );
}

function memberIn(
  owner: Exclude<MemberOwner, 'value'>,
  name: string,
  sourceFile: ts.SourceFile,
): MemberDecl | undefined {
  const classes = fileClasses(sourceFile);
  const declares = (c: ts.ClassLikeDeclaration | ts.InterfaceDeclaration): MemberDecl[] => {
    const out: MemberDecl[] = [];
    for (const m of c.members as ts.NodeArray<ts.ClassElement | ts.TypeElement>) {
      if (ts.isConstructorDeclaration(m)) {
        if (owner.static) continue;
        for (const p of m.parameters) {
          if (
            ts.isIdentifier(p.name) &&
            p.name.text === name &&
            ts.isParameterPropertyDeclaration(p, m) &&
            writtenTypeText(p, sourceFile) !== undefined
          ) {
            out.push(p);
          }
        }
        continue;
      }
      if (m.name === undefined || !ts.isIdentifier(m.name) || m.name.text !== name) continue;
      if (isStaticMember(m) !== owner.static) continue;
      if (
        ts.isPropertyDeclaration(m) ||
        ts.isPropertySignature(m) ||
        ts.isGetAccessorDeclaration(m) ||
        ts.isSetAccessorDeclaration(m) ||
        ts.isMethodDeclaration(m) ||
        ts.isMethodSignature(m)
      ) {
        out.push(m);
      }
    }
    return out;
  };
  const overridden = (c: ts.Node, depth: number): boolean =>
    depth < 32 &&
    (classes.subclasses.get(c) ?? []).some(
      (s) => declares(s).length > 0 || overridden(s, depth + 1),
    );
  let c: ts.ClassLikeDeclaration | ts.InterfaceDeclaration | undefined = owner.cls;
  for (let depth = 0; c !== undefined && depth < 32; depth++) {
    const found = declares(c);
    if (found.length > 0) {
      if (overridden(c, 0)) return undefined;
      return found.find((m) => !ts.isSetAccessorDeclaration(m)) ?? found[0];
    }
    if (ts.isInterfaceDeclaration(c)) return undefined;
    c = baseClassOf(c);
  }
  return undefined;
}

function ownerOfExpr(
  e: ts.Expression,
  sourceFile: ts.SourceFile,
  depth = 0,
): MemberOwner | undefined {
  const memo = readingMemo(sourceFile).owners;
  const n = skipParenNodes(e);
  if (memo.has(n)) return memo.get(n) ?? undefined;
  if (depth > 16) return undefined;
  memo.set(n, null);
  const owner = ownerAt(n, sourceFile, depth + 1);
  memo.set(n, owner ?? null);
  return owner;
}

function ownerAt(
  n: ts.Expression,
  sourceFile: ts.SourceFile,
  depth: number,
): MemberOwner | undefined {
  if (ts.isAsExpression(n) || ts.isTypeAssertionExpression(n)) {
    return ownerOfType(n.type, sourceFile);
  }
  if (ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n)) {
    return ownerOfExpr(n.expression, sourceFile, depth);
  }
  if (n.kind === ts.SyntaxKind.ThisKeyword) {
    for (let p: ts.Node | undefined = n.parent; p !== undefined; p = p.parent) {
      if (ts.isArrowFunction(p)) continue;
      if (ts.isFunctionDeclaration(p) || ts.isFunctionExpression(p)) return undefined;
      if (
        ts.isClassElement(p) &&
        (ts.isClassDeclaration(p.parent) || ts.isClassExpression(p.parent))
      ) {
        return { cls: p.parent, static: isStaticMember(p) };
      }
    }
    return undefined;
  }
  if (ts.isNewExpression(n)) {
    if (!ts.isIdentifier(n.expression)) return undefined;
    const cls = classAt(n.expression.text, n.expression);
    return cls !== undefined ? { cls, static: false } : undefined;
  }
  if (ts.isIdentifier(n)) {
    const cls = classAt(n.text, n);
    if (cls !== undefined) return { cls, static: true };
    const d = declarationAt(n, sourceFile);
    if (d === undefined) return undefined;
    if (ts.isBindingElement(d)) {
      const m = memberOfBinding(d, sourceFile);
      return m === undefined ? undefined : ownerOfMember(m, sourceFile, depth);
    }
    if (writtenTypeText(d, sourceFile) !== undefined) return ownerOfType(d.type, sourceFile);
    return ts.isVariableDeclaration(d) && d.initializer !== undefined
      ? ownerOfExpr(d.initializer, sourceFile, depth)
      : undefined;
  }
  if (ts.isPropertyAccessExpression(n)) {
    const m = memberOfAccess(n, sourceFile);
    if (m === 'value') return 'value';
    return m === undefined ? undefined : ownerOfMember(m, sourceFile, depth);
  }
  if (ts.isCallExpression(n)) {
    if (ts.isIdentifier(n.expression)) {
      if (VALUE_TYPE.test(n.expression.text) && calleeAt(n.expression.text, n) === undefined) {
        return 'value';
      }
      const f = calleeAt(n.expression.text, n);
      return f === undefined ? undefined : ownerOfResult(f, sourceFile, depth);
    }
    if (ts.isPropertyAccessExpression(n.expression)) {
      const m = memberOfAccess(n.expression, sourceFile);
      return m !== undefined &&
        m !== 'value' &&
        (ts.isMethodDeclaration(m) || ts.isMethodSignature(m))
        ? ownerOfResult(m, sourceFile, depth)
        : undefined;
    }
  }
  return undefined;
}

function ownerOfResult(
  f: ts.SignatureDeclaration,
  sourceFile: ts.SourceFile,
  depth: number,
): MemberOwner | undefined {
  if (writtenResultText(f, sourceFile) !== undefined) {
    if ((f.typeParameters ?? []).length > 0) return undefined;
    return ownerOfType(f.type, sourceFile);
  }
  const body = (f as { body?: ts.ConciseBody }).body;
  if (body === undefined) return undefined;
  const returns = ts.isBlock(body) ? returnsOf(body) : [body];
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
  sourceFile: ts.SourceFile,
  depth: number,
): MemberOwner | undefined {
  if (ts.isGetAccessorDeclaration(m)) return ownerOfResult(m, sourceFile, depth);
  if (ts.isMethodDeclaration(m) || ts.isMethodSignature(m) || ts.isSetAccessorDeclaration(m)) {
    return undefined;
  }
  if (writtenTypeText(m, sourceFile) !== undefined) return ownerOfType(m.type, sourceFile);
  return ts.isPropertyDeclaration(m) && m.initializer !== undefined
    ? ownerOfExpr(m.initializer, sourceFile, depth)
    : undefined;
}

function memberOfAccess(
  n: ts.PropertyAccessExpression,
  sourceFile: ts.SourceFile,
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

function memberOfBinding(be: ts.BindingElement, sourceFile: ts.SourceFile): MemberDecl | undefined {
  const memo = readingMemo(sourceFile).members;
  if (memo.has(be)) {
    const known = memo.get(be);
    return known === null || known === 'value' ? undefined : known;
  }
  memo.set(be, null);
  const path: string[] = [];
  let e: ts.Node = be;
  for (; ts.isBindingElement(e); e = e.parent.parent) {
    if (!ts.isObjectBindingPattern(e.parent)) return undefined;
    const key = e.propertyName ?? e.name;
    if (!(ts.isIdentifier(key) || ts.isStringLiteral(key))) return undefined;
    path.unshift(key.text);
  }
  let owner: MemberOwner | undefined;
  if (ts.isVariableDeclaration(e)) {
    owner =
      writtenTypeText(e, sourceFile) !== undefined
        ? ownerOfType(e.type, sourceFile)
        : e.initializer === undefined ||
            ts.isForOfStatement(e.parent.parent) ||
            ts.isForInStatement(e.parent.parent)
          ? undefined
          : ownerOfExpr(e.initializer, sourceFile);
  } else if (ts.isParameter(e) && writtenTypeText(e, sourceFile) !== undefined) {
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

function memberTyped(m: MemberDecl, sourceFile: ts.SourceFile): boolean {
  return ts.isGetAccessorDeclaration(m) || ts.isMethodDeclaration(m) || ts.isMethodSignature(m)
    ? writtenResultText(m, sourceFile) !== undefined
    : ts.isSetAccessorDeclaration(m)
      ? false
      : fieldTypeWritten(m, sourceFile);
}

function fieldTypeWritten(
  m: { readonly type?: ts.TypeNode; readonly name: ts.Node; readonly initializer?: ts.Expression },
  sourceFile: ts.SourceFile,
): boolean {
  if (writtenTypeText(m, sourceFile) !== undefined) return true;
  const init = m.initializer === undefined ? undefined : skipParenNodes(m.initializer);
  return (
    init !== undefined &&
    ts.isCallExpression(init) &&
    ts.isIdentifier(init.expression) &&
    TYPED_BUILTIN.test(init.expression.text) &&
    calleeAt(init.expression.text, init) === undefined
  );
}

function callResultWritten(m: MemberDecl, sourceFile: ts.SourceFile): boolean {
  if (ts.isMethodDeclaration(m) || ts.isMethodSignature(m)) return writesResult(m);
  if (ts.isGetAccessorDeclaration(m) || ts.isSetAccessorDeclaration(m)) return false;
  const written = writtenTypeText(m, sourceFile) !== undefined ? m.type : undefined;
  if (written !== undefined) {
    return ts.isFunctionTypeNode(written) && writesResult(written);
  }
  const init = ts.isPropertyDeclaration(m) ? m.initializer : undefined;
  return (
    init !== undefined &&
    (ts.isArrowFunction(skipParenNodes(init)) || ts.isFunctionExpression(skipParenNodes(init))) &&
    writesResult(skipParenNodes(init) as ts.ArrowFunction | ts.FunctionExpression)
  );
}

function isFieldMember(m: MemberDecl): boolean {
  return ts.isPropertyDeclaration(m) || ts.isPropertySignature(m) || ts.isParameter(m);
}

function readsOnly(node: ts.Node, sourceFile: ts.SourceFile): boolean {
  const storesNothing = readingMemo(sourceFile).pure;
  const known = storesNothing.get(node);
  if (known !== undefined) return known;
  let bad =
    ts.isCallExpression(node) ||
    ts.isNewExpression(node) ||
    ts.isTaggedTemplateExpression(node) ||
    ts.isDeleteExpression(node) ||
    (ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
    ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken));
  if (!bad && ts.isPropertyAccessExpression(node)) {
    const name = node.name.text;
    const names = fileNames(sourceFile);
    bad =
      names.accessors.has(name) ||
      !(names.members.has(name) || name === 'length' || /^[xyzwrgba]{1,4}$/.test(name));
  }
  const result =
    !bad && ts.forEachChild(node, (c) => (readsOnly(c, sourceFile) ? undefined : true)) !== true;
  storesNothing.set(node, result);
  return result;
}

type Store =
  | { readonly kind: 'value'; readonly expr: ts.Expression; readonly at: ts.Node }
  | {
      readonly kind: 'compound';
      readonly at: ts.Node;
      readonly id: ts.Identifier;
      readonly op: ts.BinaryOperator;
      readonly expr: ts.Expression;
    }
  | { readonly kind: 'opaque'; readonly expr?: ts.Expression; readonly at: ts.Node };

interface ReadingMemo {
  readonly nodes: Map<ts.Node, Reading[]>;
  readonly variables: Map<ts.Node, Reading[]>;
  readonly stores: Map<ts.Node, Store[]>;
  readonly declarations: Map<ts.Node, WalkDeclaration | null>;
  readonly tainted: Map<ts.Node, boolean>;
  readonly pure: Map<ts.Node, boolean>;
  readonly owners: Map<ts.Node, MemberOwner | null>;
  readonly members: Map<ts.Node, MemberDecl | 'value' | null>;
  readonly sites: Map<ts.Node, Map<string, Set<ts.Node>>>;
  taint?: FileTaint;
}
const readingMemos = new WeakMap<ts.SourceFile, ReadingMemo>();
function readingMemo(sourceFile: ts.SourceFile): ReadingMemo {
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

const flowSources = (sf: ts.SourceFile): flow.FlowSources =>
  flow.flowSourcesOf(
    (d) => storesOf(d, sf),
    (id) => declarationAt(id, sf),
    readingMemo(sf).sites,
  );

function declarationAt(id: ts.Identifier, sourceFile: ts.SourceFile): WalkDeclaration | undefined {
  const memo = readingMemo(sourceFile).declarations;
  const known = memo.get(id);
  if (known !== undefined) return known ?? undefined;
  const d = walkDeclarationOf(id.text, id);
  memo.set(id, d ?? null);
  return d;
}

function pulledType(v: ts.Node, sourceFile: ts.SourceFile): 'u32' | 'i32' | false {
  const taint = fileTaint(sourceFile);
  return !taint.pulled.has(v) ? false : taint.pulledU32.has(v) ? 'u32' : 'i32';
}

function storesOf(d: ts.VariableDeclaration, sourceFile: ts.SourceFile): Store[] {
  const memo = readingMemo(sourceFile).stores;
  const known = memo.get(d);
  if (known !== undefined) return known;
  const stores: Store[] = [];
  const name = (d.name as ts.Identifier).text;
  if (d.initializer !== undefined) stores.push({ kind: 'value', expr: d.initializer, at: d });
  else if (d.parent.parent !== undefined && ts.isForOfStatement(d.parent.parent)) {
    stores.push({ kind: 'opaque', expr: d.parent.parent.expression, at: d });
  }
  for (const id of identifiersNamed(sourceFile, name)) {
    if (id === d.name || declarationAt(id, sourceFile) !== d) continue;
    const up = skipParenUp(id);
    const p = up.parent;
    if (
      (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) &&
      (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      const op =
        p.operator === ts.SyntaxKind.PlusPlusToken
          ? ts.SyntaxKind.PlusToken
          : ts.SyntaxKind.MinusToken;
      const counter = ts.isForStatement(p.parent) && p.parent.incrementor === p;
      stores.push(
        counter ? { kind: 'opaque', at: p } : { kind: 'compound', id, op, expr: ONE, at: p },
      );
      continue;
    }
    const pattern = destructuringSource(up);
    if (pattern !== undefined) stores.push({ kind: 'opaque', expr: pattern, at: up });
    if (!ts.isBinaryExpression(p) || p.left !== up) continue;
    const k = p.operatorToken.kind;
    if (k === ts.SyntaxKind.EqualsToken) {
      stores.push({ kind: 'value', expr: p.right, at: p });
      continue;
    }
    if (k < ts.SyntaxKind.FirstAssignment || k > ts.SyntaxKind.LastAssignment) continue;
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
  readonly vars: Set<ts.Node>;
  readonly names: Set<string>;
  readonly members: Set<ts.Node>;
  readonly memberNames: Set<string>;
  readonly fieldNames: Set<string>;
  readonly untypedFieldNames: Set<string>;
  readonly groups: Map<ts.Node, readonly ts.VariableDeclaration[]>;
  readonly pulled: Map<ts.Node, ts.Expression[]>;
  readonly pulledU32: Set<ts.Node>;
}

function accessTainted(
  p: ts.PropertyAccessExpression,
  taint: FileTaint,
  sourceFile: ts.SourceFile,
): boolean {
  const m = memberOfAccess(p, sourceFile);
  if (m === 'value') return false;
  return m !== undefined && !ts.isSetAccessorDeclaration(m)
    ? taint.members.has(m)
    : taint.memberNames.has(p.name.text);
}

function fileTaint(sourceFile: ts.SourceFile): FileTaint {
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
  const peers: (readonly [ts.Identifier, ts.Expression])[] = [];
  const storeTarget = (access: ts.PropertyAccessExpression): ts.Node | string | undefined => {
    const m = memberOfAccess(access, sourceFile);
    if (m === undefined || ts.isSetAccessorDeclaration(m as ts.Node)) return access.name.text;
    return m !== 'value' && isFieldMember(m) && !memberTyped(m, sourceFile) ? m : undefined;
  };
  const vars: {
    d: ts.VariableDeclaration | ts.BindingElement;
    exprs: ts.Expression[];
    member?: MemberDecl;
    names?: readonly string[];
  }[] = [];
  const named: { name: string; exprs: ts.Expression[] }[] = [];
  const members = new Map<ts.Node, { name: string; field: boolean; exprs: ts.Expression[] }>();
  const memberEntry = (d: ts.Node, name: string, field: boolean): ts.Expression[] => {
    let entry = members.get(d);
    if (entry === undefined) members.set(d, (entry = { name, field, exprs: [] }));
    return entry.exprs;
  };
  const loose = new Map<string, ts.Expression[]>();
  const untypedFields = new Map<string, ts.Node[]>();
  const readByBitOperator = new Set<ts.Node>();
  const visit = (n: ts.Node): void => {
    for (const operand of untypedTreeSource(n) ? bitOperands(n) : []) {
      const d = ts.isIdentifier(operand) ? declarationAt(operand, sourceFile) : undefined;
      if (d !== undefined) readByBitOperator.add(d);
    }
    peers.push(...peerOperands(n));
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      writtenTypeText(n, sourceFile) === undefined
    ) {
      const exprs = storesOf(n, sourceFile).flatMap((s) => (s.expr === undefined ? [] : [s.expr]));
      vars.push({ d: n, exprs });
    }
    if (
      (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) &&
      n.body !== undefined &&
      writtenResultText(n, sourceFile) === undefined
    ) {
      const name =
        n.name !== undefined && ts.isIdentifier(n.name)
          ? n.name.text
          : ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name)
            ? n.parent.name.text
            : undefined;
      if (name !== undefined) {
        named.push({ name, exprs: ts.isBlock(n.body) ? returnsOf(n.body) : [n.body] });
      }
    }
    if (
      (ts.isMethodDeclaration(n) || ts.isGetAccessorDeclaration(n)) &&
      ts.isIdentifier(n.name) &&
      n.body !== undefined &&
      writtenResultText(n, sourceFile) === undefined
    ) {
      memberEntry(n, n.name.text, false).push(...returnsOf(n.body));
    }
    if (ts.isBindingElement(n) && ts.isIdentifier(n.name)) {
      let root: ts.Node = n;
      while (
        ts.isBindingElement(root) ||
        ts.isArrayBindingPattern(root) ||
        ts.isObjectBindingPattern(root)
      ) {
        root = root.parent;
      }
      const exprs: ts.Expression[] = [];
      if (n.initializer !== undefined) exprs.push(n.initializer);
      if (ts.isVariableDeclaration(root)) {
        if (root.initializer !== undefined) exprs.push(root.initializer);
        const loop = root.parent.parent;
        if (loop !== undefined && (ts.isForOfStatement(loop) || ts.isForInStatement(loop))) {
          exprs.push(loop.expression);
        }
      } else if (ts.isParameter(root)) {
        exprs.push(...bigLiteralsOf(sourceFile));
      }
      for (const id of identifiersNamed(sourceFile, n.name.text)) {
        if (id === n.name || declarationAt(id, sourceFile) !== n) continue;
        const up = skipParenUp(id);
        if (ts.isBinaryExpression(up.parent) && up.parent.left === up) exprs.push(up.parent.right);
      }
      const member = memberOfBinding(n, sourceFile);
      if (member !== undefined && !ts.isSetAccessorDeclaration(member)) {
        vars.push({ d: n, exprs, member });
      } else {
        const names: string[] = [];
        for (let e: ts.Node = n; ts.isBindingElement(e); e = e.parent.parent) {
          if (!ts.isObjectBindingPattern(e.parent)) continue;
          const key = e.propertyName ?? e.name;
          names.push(
            ts.isIdentifier(key) || ts.isStringLiteral(key) || ts.isNumericLiteral(key)
              ? key.text
              : '*',
          );
        }
        vars.push({ d: n, exprs, names });
      }
    }
    if (
      (ts.isPropertyDeclaration(n) || ts.isPropertySignature(n)) &&
      ts.isIdentifier(n.name) &&
      !fieldTypeWritten(n, sourceFile)
    ) {
      const list = untypedFields.get(n.name.text);
      if (list === undefined) untypedFields.set(n.name.text, [n]);
      else list.push(n);
      taint.untypedFieldNames.add(n.name.text);
      const exprs = memberEntry(n, n.name.text, true);
      if (ts.isPropertyDeclaration(n) && n.initializer !== undefined) exprs.push(n.initializer);
    }
    if (
      ts.isBinaryExpression(n) &&
      ts.isPropertyAccessExpression(n.left) &&
      n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= ts.SyntaxKind.LastAssignment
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
      (ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) &&
      ts.isObjectLiteralExpression(n.parent) &&
      (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))
    ) {
      const name = n.name.text;
      const value = ts.isPropertyAssignment(n) ? n.initializer : n.name;
      const list = loose.get(name);
      if (list === undefined) loose.set(name, [value]);
      else list.push(value);
    }
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  const reaches = (e: ts.Node): boolean => {
    if (untypedTreeSource(e)) return true;
    if (ts.isIdentifier(e)) {
      const d = declarationAt(e, sourceFile);
      if (d !== undefined && taint.vars.has(d)) return true;
      const p = e.parent;
      if (ts.isCallExpression(p) && p.expression === e && taint.names.has(e.text)) return true;
      if (ts.isPropertyAccessExpression(p) && p.name === e && accessTainted(p, taint, sourceFile)) {
        return true;
      }
    }
    return ts.forEachChild(e, (c) => (reaches(c) ? true : undefined)) === true;
  };
  const taintMember = (d: ts.Node, name: string, field: boolean): boolean => {
    if (taint.members.has(d)) return false;
    taint.members.add(d);
    taint.memberNames.add(name);
    if (field) taint.fieldNames.add(name);
    return true;
  };
  const looseTainted = new Set<string>();
  for (let changed = true; changed;) {
    changed = false;
    for (const [id, other] of peers) {
      const d = declarationAt(id, sourceFile);
      if (d === undefined || !ts.isVariableDeclaration(d) || taint.pulled.get(d)?.includes(other))
        continue;
      if (writtenTypeText(d, sourceFile) !== undefined || !reaches(other)) continue;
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
  const edges = new Map<ts.Node | string, (ts.Node | string)[]>();
  const readsOf = (exprs: readonly ts.Expression[]): (ts.Node | string)[] => {
    const out: (ts.Node | string)[] = [];
    const visit = (e: ts.Node): void => {
      if (ts.isIdentifier(e)) {
        const d = declarationAt(e, sourceFile);
        if (d !== undefined && taint.vars.has(d)) out.push(d);
        const p = e.parent;
        if (ts.isCallExpression(p) && p.expression === e && taint.names.has(e.text)) {
          out.push(keyOfName(e.text));
        }
        if (ts.isPropertyAccessExpression(p) && p.name === e) {
          const m = memberOfAccess(p, sourceFile);
          if (m !== undefined && m !== 'value' && !ts.isSetAccessorDeclaration(m)) {
            if (taint.members.has(m)) out.push(m);
          } else if (m === undefined && taint.memberNames.has(e.text)) {
            out.push(keyOfMemberName(e.text));
          }
        }
      }
      ts.forEachChild(e, visit);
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
  const byName = new Map<string, (ts.Node | string)[]>();
  const addByName = (name: string, key: ts.Node | string): void => {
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
  const index = new Map<ts.Node | string, number>();
  const low = new Map<ts.Node | string, number>();
  const stack: (ts.Node | string)[] = [];
  const onStack = new Set<ts.Node | string>();
  let counter = 0;
  const connect = (v: ts.Node | string): void => {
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
      const group: ts.VariableDeclaration[] = [];
      for (;;) {
        const w = stack.pop()!;
        onStack.delete(w);
        if (typeof w !== 'string' && ts.isVariableDeclaration(w as ts.Node)) {
          group.push(w as ts.VariableDeclaration);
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

function bigLiteralsOf(sourceFile: ts.SourceFile): ts.Expression[] {
  const out: ts.Expression[] = [];
  const visit = (n: ts.Node): void => {
    if (untypedTreeSource(n)) out.push(n as ts.Expression);
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  return out;
}

const untypedTreeSource = (n: ts.Node): boolean =>
  isTreeSource(n, (e) => typedNode(e) || ts.isElementAccessExpression(e));

function taintedNode(node: ts.Node, sourceFile: ts.SourceFile): boolean {
  const memo = readingMemo(sourceFile);
  const known = memo.tainted.get(node);
  if (known !== undefined) return known;
  const taint = fileTaint(sourceFile);
  let result: boolean;
  if (untypedTreeSource(node)) result = true;
  else if (ts.isNumericLiteral(node)) result = false;
  else if (ts.isIdentifier(node)) {
    const d = declarationAt(node, sourceFile);
    const p = node.parent;
    result =
      (d !== undefined && taint.vars.has(d)) ||
      (ts.isCallExpression(p) && p.expression === node && taint.names.has(node.text)) ||
      (ts.isPropertyAccessExpression(p) && p.name === node && accessTainted(p, taint, sourceFile));
  } else {
    result = ts.forEachChild(node, (c) => (taintedNode(c, sourceFile) ? true : undefined)) === true;
  }
  memo.tainted.set(node, result);
  return result;
}

interface ReadingWalk {
  readonly stack: Set<ts.Node>;
  steps: number;
  readonly pending: Map<ts.Node, Reading[]>;
  deps: Set<ts.Node | 'cut' | 'steps'>;
  bootstrap: boolean;
}

class TooDeep {
  constructor(readonly node: ts.Expression) {}
}
const READING_RESTARTS = 256;

export function readingsFrom(node: ts.Expression): Reading[] {
  const sourceFile = node.getSourceFile();
  if (!taintedNode(skipParenNodes(node), sourceFile)) return [];
  const targets: ts.Expression[] = [node];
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

function readingsOfNode(e: ts.Expression, sourceFile: ts.SourceFile, w: ReadingWalk): Reading[] {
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

function plainVariableReadings(d: ts.VariableDeclaration, sourceFile: ts.SourceFile): Reading[] {
  const out: Reading[] = [];
  for (const s of storesOf(d, sourceFile)) {
    const c = s.kind === 'value' ? constNumber(s.expr) : undefined;
    out.push(c === undefined ? UNKNOWN : numberReading(c));
  }
  return boundedReadings(out.map((x) => ({ ...x, picks: [[d, readingValue(x)] as const] })));
}

function variableReadings(
  d: ts.VariableDeclaration,
  sourceFile: ts.SourceFile,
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
  const values = new Map<ts.VariableDeclaration, Reading[]>();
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
  d: ts.VariableDeclaration,
  s: Store,
  sourceFile: ts.SourceFile,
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
const TYPED_BUILTIN = /^(f32|f16|f64|i32|u32|bool|vec[234][fiuh]?|mat[234](x[234])?[fh]?|array)$/;

function readingsAt(n: ts.Expression, sourceFile: ts.SourceFile, w: ReadingWalk): Reading[] {
  const of = (e: ts.Expression): Reading[] => readingsOfNode(e, sourceFile, w);
  const unproven = (): Reading[] => (taintedNode(n, sourceFile) ? [UNPROVEN] : []);
  const unpicked = (xs: readonly Reading[]): Reading[] => xs.map((x) => ({ ...x, picks: [] }));
  const arms = (xs: readonly ts.Expression[]): Reading[] => {
    const all = xs.map(of);
    const read = all.flatMap((a) => (a.length === 0 ? [UNKNOWN] : a));
    return all.some((a) => a.length > 0) ? boundedReadings(heldByTreeVariable(read)) : [];
  };
  if (ts.isNumericLiteral(n)) return [numberReading(Number(n.text))];
  if (ts.isElementAccessExpression(n) && !taintedNode(n.expression, sourceFile)) return [];
  if (
    ts.isAsExpression(n) ||
    ts.isNonNullExpression(n) ||
    ts.isTypeAssertionExpression(n) ||
    ts.isSatisfiesExpression(n)
  ) {
    return of(n.expression);
  }
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (k === ts.SyntaxKind.CommaToken || k === ts.SyntaxKind.EqualsToken) return of(n.right);
    if (k === ts.SyntaxKind.QuestionQuestionToken) return arms([n.left, n.right]);
    const r = binaryReadingsOf(n, k, n.left, n.right, sourceFile, w);
    if (r !== undefined) return r;
    if (
      k === ts.SyntaxKind.SlashToken ||
      k === ts.SyntaxKind.PercentToken ||
      k === ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken ||
      k === ts.SyntaxKind.AsteriskAsteriskToken
    ) {
      const read = (x: ts.Expression) => of(x).some((r) => r.tree || r.unknown === true);
      return [n.left, n.right].some(read) ? [UNKNOWN] : [];
    }
    return [];
  }
  if (ts.isPrefixUnaryExpression(n)) {
    if (n.operator === ts.SyntaxKind.PlusToken) return of(n.operand);
    const tilde = n.operator === ts.SyntaxKind.TildeToken;
    if (!tilde && n.operator !== ts.SyntaxKind.MinusToken) return unproven();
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
  if (ts.isIdentifier(n)) {
    const d = declarationAt(n, sourceFile);
    if (d === undefined) return unproven();
    if (ts.isBindingElement(d)) {
      const m = memberOfBinding(d, sourceFile);
      if (m !== undefined && memberTyped(m, sourceFile)) return [];
      if (fileTaint(sourceFile).vars.has(d)) return [UNPROVEN];
      return m !== undefined && isFieldMember(m) ? [UNPROVEN] : [UNKNOWN];
    }
    if (!ts.isVariableDeclaration(d) || !ts.isIdentifier(d.name)) return [];
    if (writtenTypeText(d, sourceFile) !== undefined) return [];
    return flow.reachingReadings(variableReadings(d, sourceFile, w), d, n, flowSources(sourceFile));
  }
  if (ts.isConditionalExpression(n)) {
    if (typedNode(n.whenTrue) || typedNode(n.whenFalse)) {
      const other = typedNode(n.whenTrue) ? n.whenFalse : n.whenTrue;
      const typed = typedNode(n.whenTrue) ? n.whenTrue : n.whenFalse;
      if (/^i32\(|^ii$/.test(skipParenNodes(typed).getText(sourceFile))) return [];
      return of(other);
    }
    return arms([n.whenTrue, n.whenFalse]);
  }
  if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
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
    if (!ts.isBlock(f.body)) return unpicked(arms([f.body]));
    return unpicked(arms(returnsOf(f.body)));
  }
  const member =
    ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)
      ? { access: n.expression, getter: false }
      : ts.isPropertyAccessExpression(n)
        ? { access: n, getter: true }
        : undefined;
  if (member !== undefined) {
    const name = member.access.name.text;
    const object = skipParenNodes(member.access.expression);
    const m = memberOfAccess(member.access, sourceFile);
    if (m === 'value') return [];
    if (m !== undefined && !ts.isSetAccessorDeclaration(m)) {
      const callable = ts.isMethodDeclaration(m) || ts.isMethodSignature(m);
      if (member.getter === callable) return unproven();
      if (memberTyped(m, sourceFile)) {
        if (callable && (m.typeParameters ?? []).length > 0) return unproven();
        return [];
      }
      if (ts.isGetAccessorDeclaration(m) || ts.isMethodDeclaration(m)) {
        return m.body === undefined ? unproven() : unpicked(arms(returnsOf(m.body)));
      }
      return [UNPROVEN];
    }
    const returns: ts.Expression[] = [];
    let typedResult = false;
    for (const id of identifiersNamed(sourceFile, name)) {
      const p = id.parent;
      const kind = member.getter ? ts.isGetAccessorDeclaration(p) : ts.isMethodDeclaration(p);
      if (!kind) continue;
      const d = p as ts.MethodDeclaration | ts.GetAccessorDeclaration;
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
      (ts.isCallExpression(object) &&
        ts.isIdentifier(object.expression) &&
        TYPED_BUILTIN.test(object.expression.text))
    ) {
      return [];
    }
  }
  return unproven();
}

function binaryReadingsOf(
  node: ts.Node,
  k: ts.SyntaxKind,
  left: ts.Expression,
  right: ts.Expression,
  sourceFile: ts.SourceFile,
  w: ReadingWalk,
): Reading[] | undefined {
  const bit = BITWISE.has(k);
  const arith =
    k === ts.SyntaxKind.PlusToken ||
    k === ts.SyntaxKind.MinusToken ||
    k === ts.SyntaxKind.AsteriskToken;
  if (!bit && !arith) return undefined;
  const lv = writtenNumber(left);
  const rv = writtenNumber(right);
  const rootOf = (ua: number, ub: number): number =>
    k === ts.SyntaxKind.BarToken
      ? (ua | ub) >>> 0
      : k === ts.SyntaxKind.AmpersandToken
        ? (ua & ub) >>> 0
        : k === ts.SyntaxKind.CaretToken
          ? (ua ^ ub) >>> 0
          : k === ts.SyntaxKind.LessThanLessThanToken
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
      case ts.SyntaxKind.PlusToken:
        return unsigned ? (x + y) >>> 0 : x + y;
      case ts.SyntaxKind.MinusToken:
        return unsigned ? (x - y) >>> 0 : x - y;
      case ts.SyntaxKind.AsteriskToken:
        return unsigned ? Math.imul(x, y) >>> 0 : x * y;
      case ts.SyntaxKind.BarToken:
        return unsigned ? (x | y) >>> 0 : x | y;
      case ts.SyntaxKind.AmpersandToken:
        return unsigned ? (x & y) >>> 0 : x & y;
      case ts.SyntaxKind.CaretToken:
        return unsigned ? (x ^ y) >>> 0 : x ^ y;
      case ts.SyntaxKind.LessThanLessThanToken:
        return unsigned ? (x << (y & 31)) >>> 0 : x << (y & 31);
      default:
        return unsigned ? x >>> (y & 31) : x >> (y & 31);
    }
  };
  const typedPart = (e: ts.Expression) =>
    typedNode(e) || ts.isElementAccessExpression(e) || ts.isPropertyAccessExpression(e);
  const shiftByTypedAmount =
    (bs.length === 0 || (rv === undefined && containsPart(right, typedPart))) &&
    (k === ts.SyntaxKind.LessThanLessThanToken || k === ts.SyntaxKind.GreaterThanGreaterThanToken);
  const keepsCongruence = k !== ts.SyntaxKind.GreaterThanGreaterThanToken;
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
  const typedShift = k === ts.SyntaxKind.LessThanLessThanToken || !keepsCongruence;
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
      k === ts.SyntaxKind.AmpersandToken ? maskValue(typedSide, constantOf) : undefined;
    if (typedMask !== undefined && !besideTyped.some((x) => x.unknown || plainUnproven(x))) {
      return [{ ...AGREEING, bound: typedMask }];
    }
    if (peer !== 'i32' && peer !== 'f32' && differing) return [CONGRUENT];
  }
  const wrapped = (x: number, y: number): number =>
    k === ts.SyntaxKind.AsteriskToken ? Math.imul(x, y) : op(x, y, false) | 0;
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
  readonly node: ts.Expression;
  readonly operation: ts.Node;
  readonly operator: string;
  readonly readings: TwoReadings;
  readonly peer?: 'i32' | 'u32';
  readonly target: boolean;
  diagnostic: TsCompilerDiagnostic;
}

const readingsRefusalsOf = new WeakMap<ts.SourceFile, ReadingsRefusal[]>();

function declaredWith(name: string, at: ts.Node, type: string): string | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !ts.isVariableDeclaration(d) || d.initializer === undefined)
    return undefined;
  const list = d.parent;
  const keyword =
    ts.isVariableDeclarationList(list) && list.flags & ts.NodeFlags.Const ? 'const' : 'let';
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

export function kindlessSource(node: ts.Expression, depth = 0): boolean {
  const n = skipParenNodes(node);
  const sourceFile = n.getSourceFile();
  if (depth > 16) return false;
  const part = (e: ts.Expression) =>
    writtenNumber(e) !== undefined || writtenBitTree(e) || inferredInteger(e, depth + 1);
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return kindlessSource(n.left, depth + 1);
    }
    const op =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.BarToken ||
      k === ts.SyntaxKind.AmpersandToken ||
      k === ts.SyntaxKind.CaretToken;
    return (
      op &&
      part(n.left) &&
      part(n.right) &&
      (kindlessSource(n.left, depth + 1) || kindlessSource(n.right, depth + 1))
    );
  }
  if (
    ts.isPrefixUnaryExpression(n) &&
    (n.operator === ts.SyntaxKind.MinusToken || n.operator === ts.SyntaxKind.TildeToken)
  ) {
    return kindlessSource(n.operand, depth + 1);
  }
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      ts.isVariableDeclaration(d) &&
      ts.isSourceFile(d.parent.parent.parent) &&
      writtenTypeText(d, sourceFile) === undefined &&
      d.initializer !== undefined &&
      writtenBitTree(d.initializer)
    );
  }
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every((e) => part(e)) && carried.some((e) => kindlessSource(e, depth + 1));
  }
  if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
    const f = functionNamed(sourceFile, n.expression.text);
    if (f?.body === undefined) return false;
    const generic = genericArgument(f, n, sourceFile);
    if (generic !== undefined) return generic !== null && inferredInteger(generic, depth + 1);
    if (writtenResultText(f, sourceFile) !== undefined) return false;
    const returns: ts.ReturnStatement[] = [];
    const walk = (x: ts.Node): void => {
      if (ts.isReturnStatement(x)) returns.push(x);
      else if (!ts.isFunctionLike(x)) ts.forEachChild(x, walk);
    };
    ts.forEachChild(f.body, walk);
    return (
      returns.length > 0 &&
      returns.every((r) => r.expression !== undefined && inferredInteger(r.expression, depth + 1))
    );
  }
  return false;
}

export function reassignedAnywhere(d: ts.VariableDeclaration): boolean {
  if (!ts.isIdentifier(d.name)) return false;
  const name = d.name.text;
  return identifiersNamed(d.getSourceFile(), name).some((id) => {
    if (id === d.name) return false;
    const p = skipParenUp(id);
    const parent = p.parent;
    const target =
      (ts.isBinaryExpression(parent) &&
        parent.left === p &&
        parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
      ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
        (parent.operator === ts.SyntaxKind.PlusPlusToken ||
          parent.operator === ts.SyntaxKind.MinusMinusToken));
    return target && declarationOf(name, id) === d;
  });
}

function calleeAt(
  name: string,
  at: ts.Node,
): ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | undefined {
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isBlock(n) || ts.isSourceFile(n)) {
      for (const st of n.statements) {
        if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
      }
    }
  }
  const d = declarationOf(name, at);
  if (
    d !== undefined &&
    ts.isVariableDeclaration(d) &&
    d.initializer !== undefined &&
    (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))
  ) {
    return d.initializer;
  }
  return undefined;
}

function writesResult(f: ts.SignatureDeclaration): boolean {
  const result = writtenResultText(f, f.getSourceFile());
  return result !== undefined && !(f.typeParameters ?? []).some((t) => t.name.text === result);
}

export function provenTyped(node: ts.Expression, depth = 0): boolean {
  const n = skipParenNodes(node);
  if (depth > 32) return false;
  if (writtenNumber(n) !== undefined) return false;
  if (ts.isCallExpression(n)) {
    const callee = n.expression;
    if (ts.isIdentifier(callee)) {
      if (/^(i32|u32|f32|f16|bool|vec[234][iuf]?|mat[234](x[234])?f?|array)$/.test(callee.text)) {
        return true;
      }
      const carried = carriedParts(n);
      if (carried !== undefined) return carried.some((e) => provenTyped(e, depth + 1));
      const f = calleeAt(callee.text, n);
      if (f !== undefined) return writesResult(f);
      return n.arguments.length === 0 || n.arguments.some((e) => provenTyped(e, depth + 1));
    }
    if (ts.isPropertyAccessExpression(callee)) {
      const sourceFile = n.getSourceFile();
      const m = memberOfAccess(callee, sourceFile);
      if (m === 'value') return true;
      if (m !== undefined) return callResultWritten(m, sourceFile);
      const members = identifiersNamed(sourceFile, callee.name.text)
        .map((id) => id.parent)
        .filter(
          (p): p is MemberDecl =>
            (ts.isMethodDeclaration(p) ||
              ts.isMethodSignature(p) ||
              ts.isPropertyDeclaration(p) ||
              ts.isPropertySignature(p) ||
              ts.isGetAccessorDeclaration(p)) &&
            p.name.kind === ts.SyntaxKind.Identifier &&
            (p.name as ts.Identifier).text === callee.name.text,
        );
      return members.every((d) => callResultWritten(d, sourceFile));
    }
    return true;
  }
  if (ts.isPropertyAccessExpression(n)) {
    const sourceFile = n.getSourceFile();
    const m = memberOfAccess(n, sourceFile);
    if (m === 'value') return true;
    if (m !== undefined && !ts.isSetAccessorDeclaration(m)) return memberTyped(m, sourceFile);
    return memberNameTyped(n.name.text, sourceFile);
  }
  if (ts.isElementAccessExpression(n)) return true;
  if (ts.isIdentifier(n)) {
    const element = walkDeclarationOf(n.text, n);
    if (element !== undefined && ts.isBindingElement(element)) {
      const sourceFile = n.getSourceFile();
      const m = memberOfBinding(element, sourceFile);
      if (m !== undefined && !ts.isSetAccessorDeclaration(m)) return memberTyped(m, sourceFile);
      if (!ts.isObjectBindingPattern(element.parent)) return true;
      const key = element.propertyName ?? element.name;
      return ts.isIdentifier(key) || ts.isStringLiteral(key)
        ? memberNameTyped(key.text, sourceFile)
        : false;
    }
    const d = declarationOf(n.text, n);
    if (d === undefined) return true;
    if (ts.isParameter(d)) return writtenTypeText(d, n.getSourceFile()) !== undefined;
    if (writtenTypeText(d, n.getSourceFile()) !== undefined) return true;
    if (ts.isSourceFile(d.parent.parent.parent) && !(d.parent.flags & ts.NodeFlags.Const)) {
      return false;
    }
    if (reassignedAnywhere(d) || d.initializer === undefined) return false;
    return provenTyped(d.initializer, depth + 1);
  }
  if (ts.isPrefixUnaryExpression(n)) return provenTyped(n.operand, depth + 1);
  if (ts.isConditionalExpression(n)) {
    return provenTyped(n.whenTrue, depth + 1) || provenTyped(n.whenFalse, depth + 1);
  }
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return provenTyped(n.left, depth + 1);
    }
    return provenTyped(n.left, depth + 1) || provenTyped(n.right, depth + 1);
  }
  return true;
}

function memberNameTyped(name: string, sourceFile: ts.SourceFile): boolean {
  if (fileTaint(sourceFile).untypedFieldNames.has(name)) return false;
  return identifiersNamed(sourceFile, name)
    .map((id) => id.parent)
    .filter((p): p is ts.GetAccessorDeclaration => ts.isGetAccessorDeclaration(p))
    .every(writesResult);
}

function carriedParts(n: ts.Expression): readonly ts.Expression[] | undefined {
  if (ts.isConditionalExpression(n)) return [n.whenTrue, n.whenFalse];
  if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return undefined;
  const name = n.expression.text;
  if (name === 'select' && n.arguments.length === 3) return n.arguments.slice(0, 2);
  if (['abs', 'sign', 'min', 'max', 'clamp'].includes(name) && n.arguments.length > 0) {
    return n.arguments;
  }
  return undefined;
}

function genericArgument(
  f: ts.FunctionDeclaration,
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
): ts.Expression | null | undefined {
  const result = writtenResultText(f, sourceFile);
  if (result === undefined || !(f.typeParameters ?? []).some((t) => t.name.text === result)) {
    return undefined;
  }
  const at = f.parameters.findIndex(
    (p) => p.type !== undefined && p.type.getText(sourceFile) === result,
  );
  const returns: ts.ReturnStatement[] = [...(f.body?.statements ?? [])].filter(
    ts.isReturnStatement,
  );
  const param = f.parameters[at];
  if (
    param === undefined ||
    !ts.isIdentifier(param.name) ||
    returns.length === 0 ||
    !returns.every(
      (r) =>
        r.expression !== undefined &&
        ts.isIdentifier(skipParenNodes(r.expression)) &&
        (skipParenNodes(r.expression) as ts.Identifier).text === (param.name as ts.Identifier).text,
    )
  ) {
    return null;
  }
  return call.arguments[at] ?? null;
}

function inferredInteger(node: ts.Expression, depth: number): boolean {
  const n = skipParenNodes(node);
  if (depth > 16) return false;
  if (writtenBitTree(n) || kindlessSource(n, depth + 1)) return true;
  const part = (e: ts.Expression) =>
    writtenNumber(e) !== undefined || inferredInteger(e, depth + 1);
  const carried = carriedParts(n);
  if (carried !== undefined) {
    return carried.every(part) && carried.some((e) => inferredInteger(e, depth + 1));
  }
  if (ts.isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (isShift(k)) {
      return inferredInteger(n.left, depth + 1);
    }
    const op =
      k === ts.SyntaxKind.PlusToken ||
      k === ts.SyntaxKind.MinusToken ||
      k === ts.SyntaxKind.AsteriskToken ||
      k === ts.SyntaxKind.PercentToken ||
      k === ts.SyntaxKind.BarToken ||
      k === ts.SyntaxKind.AmpersandToken ||
      k === ts.SyntaxKind.CaretToken;
    return op && part(n.left) && part(n.right) && (!constantTree(n.left) || !constantTree(n.right));
  }
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return (
      d !== undefined &&
      ts.isVariableDeclaration(d) &&
      writtenTypeText(d, n.getSourceFile()) === undefined &&
      d.initializer !== undefined &&
      inferredInteger(d.initializer, depth + 1)
    );
  }
  return false;
}

export function declarationWithType(name: string, at: ts.Node, type: string): string | undefined {
  return declaredWith(name, at, type);
}
