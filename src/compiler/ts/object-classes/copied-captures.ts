import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { cellIndexName, wantCell } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { pushDiag } from '../lower/push-diag.js';
import type { StructLookup } from '../optional/values.js';
import { writesOfCalls, type WritesOfCalls } from './call-writes.js';
import { holdersOf, type CanHold } from './holders.js';
import { ELSEWHERE } from './flow-state.js';
import type { CapturedObject } from './flow-question.js';
import { flowOf } from './literal-flow.js';
import { PASS_IT } from './pass-it.js';
import { readsShared, type ReadsShared } from './shared-reads.js';
import { fieldsReadOf, type FieldsRead } from './read-fields.js';
import { capturesByField } from './registry.js';
import {
  SELF,
  givingOf,
  inFunction,
  isBuiltHere,
  isNewObject,
  isSoleName,
  takesOldObject,
} from './sole-name.js';
import type { Lowered, Named } from './known-uses.js';
import { eachWrite, placeOf } from './written-while-held.js';

export interface CopiedCapture {
  readonly owner: string;
  readonly irName: string;
  readonly name: string;
  readonly decl: ts.Node;
  readonly use: ts.Node;
  readonly cellable: boolean;
  readonly isInCell: boolean;
  readonly parts: ReadonlySet<string>;
}

export interface CaptureInMethod {
  readonly method: string;
  readonly irName: string;
  readonly decl: ts.Node;
}

const inMethods = new WeakMap<ts.SourceFile, CaptureInMethod[]>();

export function noteCaptureInMethod(sourceFile: ts.SourceFile, capture: CaptureInMethod): void {
  const mine = inMethods.get(sourceFile) ?? [];
  mine.push(capture);
  inMethods.set(sourceFile, mine);
}

const copies = new WeakMap<ts.SourceFile, CopiedCapture[]>();

export function noteCopiedCapture(sourceFile: ts.SourceFile, copy: CopiedCapture): void {
  const mine = copies.get(sourceFile) ?? [];
  mine.push(copy);
  copies.set(sourceFile, mine);
}

interface InMethods {
  readonly written: ReadonlySet<ts.Node>;
  readonly read: ReadonlyMap<ts.Node, FieldsRead>;
  readonly names: ReadonlyMap<ts.Node, readonly Named[]>;
}

function usesInMethods(sourceFile: ts.SourceFile, funcs: ReadonlyMap<string, FuncDecl>): InMethods {
  const written = new Set<ts.Node>();
  const read = new Map<ts.Node, FieldsRead>();
  const names = new Map<ts.Node, Named[]>();
  for (const { method, irName, decl } of inMethods.get(sourceFile) ?? []) {
    const f = funcs.get(method);
    if (f === undefined) continue;
    names.set(decl, [...(names.get(decl) ?? []), { f, name: irName }]);
    eachWrite(f.body, funcs, ({ root }) => {
      if (root === irName) written.add(decl);
    });
    const now = fieldsReadOf(f, irName, funcs);
    const before = read.has(decl) ? read.get(decl) : new Set<string>();
    read.set(decl, now && before && new Set([...before, ...now]));
  }
  inMethods.delete(sourceFile);
  return { written, read, names };
}

function buildsAlone(f: FuncDecl, lowered: Lowered): boolean {
  let handsOn = false;
  const visit = (e: Expr): void => {
    if (e.op === 'call' && e.args.some((a) => placeOf(a).root === SELF)) handsOn = true;
  };
  const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  f.body.forEach(walk);
  return classFunctionOf(f)?.kind === 'ctor' && !handsOn && isBuiltHere(f, SELF, lowered);
}

function reachedFunctions(funcs: ReadonlyMap<string, FuncDecl>): ReadonlySet<FuncDecl> {
  const reached = new Set<FuncDecl>();
  const queue = [...funcs.values()].filter((f) => classFunctionOf(f)?.kind !== 'method');
  const visit = (e: Expr): void => {
    const callee = e.op === 'call' ? funcs.get(e.fn) : undefined;
    if (callee !== undefined) queue.push(callee);
  };
  const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  for (let f = queue.pop(); f !== undefined; f = queue.pop()) {
    if (reached.has(f)) continue;
    reached.add(f);
    f.body.forEach(walk);
  }
  return reached;
}

function writtenParts(lowered: Lowered): ReadonlySet<string> {
  const written = new Set<string>();
  for (const f of reachedFunctions(lowered.funcs)) {
    if (f.span === undefined) continue;
    const isNew = buildsAlone(f, lowered);
    eachWrite(f.body, lowered.funcs, ({ root, owners }) => {
      if (!isNew || root !== SELF) owners.forEach((t) => written.add(t));
    });
  }
  return written;
}

type Verdict = 'kept' | 'written by name' | 'written otherwise' | 'outlives';

interface Question {
  readonly f: FuncDecl;
  readonly object: Omit<CapturedObject, 'isSole'>;
  readonly builds: (e: Expr) => boolean;
  readonly isNew?: boolean;
  readonly handedAt?: number;
  readonly handsTo?: ReadonlySet<string>;
}

interface Asked {
  readonly parts: ReadonlySet<string>;
  readonly lowered: Lowered;
  readonly writesOf: WritesOfCalls;
  readonly canHold: CanHold;
  readonly cell: ts.Node | undefined;
  readonly readsShared: ReadsShared;
}

function verdictOf(
  question: Question,
  asked: Asked,
  open: ReadonlySet<string> = new Set(),
): Verdict {
  const { f, object, isNew = false } = question;
  const { parts, lowered } = asked;
  const { name, isWrittenInside } = object;
  const holds = (types: Iterable<string>): boolean => [...types].some((t) => parts.has(t));
  const ifWritten = (): Verdict => (holds(writtenParts(lowered)) ? 'outlives' : 'kept');
  const isParam = f.params.some((p) => p.name === name);
  const giving = name === undefined ? 'away' : givingOf(f, name, lowered);
  const isUnderstood =
    isNew ||
    (name !== undefined &&
      giving !== 'away' &&
      (isParam ? !takesOldObject(f, name, lowered) : isBuiltHere(f, name, lowered)));
  if (!isUnderstood) return ifWritten();
  const isSole = isNew || !isParam;
  const isApart = (root: string | undefined): boolean =>
    root !== undefined && (isSoleName(f, root, lowered) || areApart(f, name ?? '', root, lowered));
  const flow = flowOf({
    ...question,
    ...asked,
    object: { ...object, isSole },
    isOtherRead: ({ root, owners }, type) => !isSole && holds([type, ...owners]) && !isApart(root),
    readsOtherwise: (callee) => !isSole && asked.readsShared(callee, (t) => parts.has(t)),
    isOtherWrite: ({ root, owners, site }) =>
      !isSole && holds(owners) && !isApart(root) && (site === undefined || site !== asked.cell),
  });
  const leaves = flow.leavesInResult || flow.leavesElsewhere || flow.leavesThrough.size > 0;
  if (flow.isStaleOtherwise) return 'written otherwise';
  if (!flow.isBuilt) return ifWritten();
  const isReturned = !isNew && giving === 'in the result';
  if (isReturned && leaves) return ifWritten();
  if (flow.isStaleByName) return 'written by name';
  if (isSole || (!leaves && !isWrittenInside)) return 'kept';
  const handsTo = new Set([...flow.leavesThrough, ...(flow.leavesElsewhere ? [ELSEWHERE] : [])]);
  const calls = callsOf(f, object, handsTo, lowered);
  if (isReturned) return calls.every((q) => q.isNew) ? 'kept' : ifWritten();
  const key = `${f.name} ${name} ${[...handsTo].join()}`;
  if (open.has(key)) return 'kept';
  const inner = new Set([...open, key]);
  return calls.every((q) => verdictOf(q, asked, inner) === 'kept') ? 'kept' : ifWritten();
}

function areOtherParts(a: Expr, b: Expr): boolean {
  const [x, y] = [placeOf(a).steps, placeOf(b).steps];
  return x.some((s, i) => i < y.length && s !== undefined && y[i] !== undefined && s !== y[i]);
}

function keepsItsParts(f: FuncDecl, name: string, lowered: Lowered): boolean {
  if (isSoleName(f, name, lowered)) return true;
  const isParam = f.params.some((p) => p.name === name);
  return isParam && givingOf(f, name, lowered) === 'not' && !takesOldObject(f, name, lowered);
}

function areApart(
  f: FuncDecl,
  a: string,
  b: string,
  lowered: Lowered,
  open: ReadonlySet<string> = new Set(),
): boolean {
  const [at, bt] = [a, b].map((n) => f.params.findIndex((p) => p.name === n)) as [number, number];
  if (at < 0 || bt < 0) return false;
  const key = `${f.name} ${a} ${b}`;
  if (open.has(key)) return true;
  const inner = new Set([...open, key]);
  let apart = true;
  for (const g of lowered.funcs.values()) {
    const visit = (e: Expr): void => {
      if (e.op !== 'call' || e.fn !== f.name) return;
      const [x, y] = [e.args[at], e.args[bt]];
      if (x === undefined || y === undefined) return;
      if (isNewObject(x, lowered) || isNewObject(y, lowered)) return;
      const [p, q] = [placeOf(x).root, placeOf(y).root];
      if (p === undefined || q === undefined) apart = false;
      else if (p === q) apart &&= areOtherParts(x, y) && keepsItsParts(g, p, lowered);
      else if (!isSoleName(g, p, lowered) && !isSoleName(g, q, lowered))
        apart &&= areApart(g, p, q, lowered, inner);
    };
    const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
    g.body.forEach(walk);
  }
  return apart;
}

function callsOf(
  callee: FuncDecl,
  object: Question['object'],
  handsTo: ReadonlySet<string>,
  lowered: Lowered,
): readonly Question[] {
  const handedAt = callee.params.findIndex((p) => p.name === object.name);
  return [...lowered.funcs.values()].flatMap((f) => {
    const questions: Question[] = [];
    const visit = (e: Expr): void => {
      if (e.op !== 'call' || e.fn !== callee.name) return;
      const arg = e.args[handedAt];
      const at = arg && placeOf(arg);
      questions.push({
        f,
        object: {
          ...object,
          name: at?.root,
          steps: [...(at?.steps ?? []), ...object.steps],
          isVariable: false,
          isInCell: false,
        },
        builds: (x) => x === e,
        isNew: arg !== undefined && isNewObject(arg, lowered, inFunction(f)),
        handedAt,
        handsTo,
      });
    };
    const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
    f.body.forEach(walk);
    return questions;
  });
}

export function settleCopiedCaptures(
  sourceFile: ts.SourceFile,
  funcs: readonly FuncDecl[],
  diagnostics: TsCompilerDiagnostic[],
  structs: StructLookup,
): void {
  const mine = copies.get(sourceFile) ?? [];
  copies.delete(sourceFile);
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const inMethod = usesInMethods(sourceFile, byName);
  const lowered: Lowered = {
    funcs: byName,
    structs,
    captures: new Map(
      [...capturesByField(sourceFile)].map(([struct, fields]) => [
        struct,
        new Map([...fields].map(([field, decl]) => [field, inMethod.names.get(decl) ?? []])),
      ]),
    ),
  };
  if (mine.length === 0) return;
  const writesOf = writesOfCalls(lowered);
  const canHold = holdersOf(lowered.captures, structs);
  for (const copy of mine) {
    const f = lowered.funcs.get(copy.owner);
    if (f === undefined) continue;
    const { isInCell, irName } = copy;
    const builds = buildsOver(isInCell ? cellIndexName(irName) : irName, canHold);
    const object = {
      name: irName,
      steps: [],
      reads: inMethod.read.get(copy.decl),
      isVariable: true,
      isInCell,
      isWrittenInside: isInCell || inMethod.written.has(copy.decl),
    };
    const cell = isInCell ? copy.decl : undefined;
    const mineAsked = { ...lowered, ownCell: cell };
    const asked = {
      parts: copy.parts,
      lowered: mineAsked,
      writesOf,
      canHold,
      cell,
      readsShared: readsShared(lowered.funcs, cell),
    };
    const answer = verdictOf({ f, object, builds }, asked);
    const isWritten = answer === 'kept' && !isInCell && object.isWrittenInside;
    const verdict = isWritten ? 'written by name' : answer;
    if (verdict === 'kept') continue;
    if (verdict === 'written by name' && copy.cellable && isBuiltIn(f, builds))
      wantCell(sourceFile, copy.decl);
    else refuse(copy, SENTENCES[verdict](copy.name), sourceFile, diagnostics);
  }
}

const buildsOver =
  (captured: string, canHold: CanHold) =>
  (e: Expr): boolean =>
    e.op === 'construct' &&
    canHold(e.type) &&
    e.args.some((a) => (a.op === 'varref' || a.op === 'param') && a.name === captured);

function isBuiltIn(f: FuncDecl, builds: (e: Expr) => boolean): boolean {
  let found = false;
  const walk = (s: Stmt): void =>
    eachStmtExpr(s, (e) => eachExpr(e, (x) => void (found ||= builds(x))), walk);
  f.body.forEach(walk);
  return found;
}

function refuse(
  copy: CopiedCapture,
  message: string,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(diagnostics, sourceFile, copy.use, message, TS_CODES.UNSUPPORTED);
}

export const writtenAfterwards = (name: string): string =>
  `"${name}" is read by a method of an object literal, and it is written after the ` +
  `literal exists. A method keeps the value "${name}" had when the literal was ` +
  `built, and a variable that changes later is not supported yet (change 0166, ` +
  `deviation D-1). ${PASS_IT}`;

const writtenElsewhere = (name: string): string =>
  `"${name}" is read by a method of an object literal, and the object can have another name. A ` +
  `write under that name while the literal is in use does not reach the method, which keeps the ` +
  `value "${name}" had when the literal was built. That is not supported yet (change 0166, ` +
  `deviation D-1). ${PASS_IT}`;

const outlivesTheCall = (name: string): string =>
  `"${name}" is used by a method of an object literal, and another name can hold the object ` +
  `after this call. The literal has its own copy of the object, so a write on one side does not ` +
  `reach the other. That is not supported yet (change 0166, deviation D-1). ${PASS_IT}`;

const SENTENCES: Record<Exclude<Verdict, 'kept'>, (name: string) => string> = {
  'written by name': writtenAfterwards,
  'written otherwise': writtenElsewhere,
  outlives: outlivesTheCall,
};
