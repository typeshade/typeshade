import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { cellIndexName, wantCell } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { pushDiag } from '../lower/push-diag.js';
import type { StructLookup } from '../optional/values.js';
import { writesOfCalls, writtenPlaces, type WritesOfCalls } from './call-writes.js';
import { buildsOver, holdersOf, lifeOfLiteral, type Builds, type CanHold } from './literal-life.js';
import { capturedFieldsOf } from './registry.js';
import {
  SELF,
  isBuiltHere,
  isGivenAway,
  isNewObject,
  isSoleName,
  type Lowered,
} from './sole-name.js';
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

function writtenInMethods(
  sourceFile: ts.SourceFile,
  funcs: ReadonlyMap<string, FuncDecl>,
): ReadonlySet<ts.Node> {
  const written = new Set<ts.Node>();
  for (const { method, irName, decl } of inMethods.get(sourceFile) ?? [])
    eachWrite(funcs.get(method)?.body ?? [], funcs, ({ root }) => {
      if (root === irName) written.add(decl);
    });
  inMethods.delete(sourceFile);
  return written;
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

function writtenParts(lowered: Lowered): ReadonlySet<string> {
  const written = new Set<string>();
  for (const f of lowered.funcs.values()) {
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
  readonly captured: string | undefined;
  readonly builds: Builds;
  readonly isInCell?: boolean;
  readonly isNew?: boolean;
  readonly handedAt?: number;
}

function verdictOf(
  { f, captured, builds, isInCell = false, isNew = false, handedAt }: Question,
  parts: ReadonlySet<string>,
  lowered: Lowered,
  writesOf: WritesOfCalls,
  canHold: CanHold,
  open: ReadonlySet<string> = new Set(),
): Verdict {
  const { funcs } = lowered;
  const holds = (types: Iterable<string>): boolean => [...types].some((t) => parts.has(t));
  const isParam = f.params.some((p) => p.name === captured);
  const isKeptHere = captured !== undefined && !isGivenAway(f, captured, lowered, isInCell);
  const isSole =
    isNew || (captured !== undefined && !isParam && isSoleName(f, captured, lowered, isInCell));
  const isApart = (root: string | undefined): boolean => {
    if (root === undefined) return false;
    if (isSoleName(f, root, lowered)) return true;
    if (!isParam || captured === undefined) return false;
    return isBuiltHere(f, root, lowered) || (isKeptHere && areApart(f, captured, root, lowered));
  };
  const life = lifeOfLiteral({
    owner: f,
    captured,
    ...(handedAt === undefined ? {} : { handedAt }),
    builds,
    funcs,
    canHold,
    isOtherWrite: ({ root, owners }) => !isSole && holds(owners) && !isApart(root),
    writtenBy: (call) => writtenPlaces(call, lowered, writesOf),
  });
  if (life.isWrittenOtherwise) return 'written otherwise';
  if (life.isWrittenByName && !isInCell)
    return isParam || isKeptHere || life.leaves === 'not' ? 'written by name' : 'outlives';
  if (isSole || life.leaves === 'not' || !holds(writtenParts(lowered))) return 'kept';
  if (!isParam || !isKeptHere || life.leaves === 'elsewhere') return 'outlives';
  const key = `${f.name} ${captured}`;
  if (open.has(key)) return 'kept';
  const inner = new Set([...open, key]);
  const index = f.params.findIndex((p) => p.name === captured);
  const isKept = callsOf(f, index, lowered).every(
    (q) => verdictOf(q, parts, lowered, writesOf, canHold, inner) === 'kept',
  );
  return isKept ? 'kept' : 'outlives';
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
      else if (p !== q && !isSoleName(g, p, lowered) && !isSoleName(g, q, lowered))
        apart &&= areApart(g, p, q, lowered, inner);
    };
    const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
    g.body.forEach(walk);
  }
  return apart;
}

function callsOf(callee: FuncDecl, index: number, lowered: Lowered): readonly Question[] {
  return [...lowered.funcs.values()].flatMap((f) => {
    const questions: Question[] = [];
    const visit = (e: Expr): void => {
      if (e.op !== 'call' || e.fn !== callee.name) return;
      const arg = e.args[index];
      questions.push({
        f,
        captured: arg && placeOf(arg).root,
        builds: (x) => x === e,
        isNew: arg !== undefined && isNewObject(arg, lowered),
        handedAt: index,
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
  const lowered: Lowered = {
    funcs: new Map(funcs.map((f) => [f.name, f])),
    structs,
    captures: capturedFieldsOf(sourceFile),
  };
  const inMethod = writtenInMethods(sourceFile, lowered.funcs);
  if (mine.length === 0) return;
  const writesOf = writesOfCalls(lowered);
  const canHold = holdersOf(lowered.captures, structs);
  for (const copy of mine) {
    const f = lowered.funcs.get(copy.owner);
    if (f === undefined) continue;
    const { isInCell, irName } = copy;
    const builds = buildsOver(isInCell ? cellIndexName(irName) : irName, canHold);
    const asked = { f, captured: irName, builds, isInCell };
    const answer = verdictOf(asked, copy.parts, lowered, writesOf, canHold);
    const isWritten = answer === 'kept' && !isInCell && inMethod.has(copy.decl);
    const verdict = isWritten ? 'written by name' : answer;
    if (verdict === 'kept') continue;
    if (verdict === 'written by name' && copy.cellable && isBuiltIn(f, builds))
      wantCell(sourceFile, copy.decl);
    else refuse(copy, SENTENCES[verdict](copy.name), sourceFile, diagnostics);
  }
}

function isBuiltIn(f: FuncDecl, builds: Builds): boolean {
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
  `deviation D-1).`;

const writtenElsewhere = (name: string): string =>
  `"${name}" is read by a method of an object literal, and the object can have another name. A ` +
  `write under that name while the literal is in use does not reach the method, which keeps the ` +
  `value "${name}" had when the literal was built. That is not supported yet (change 0166, ` +
  `deviation D-1).`;

const outlivesTheCall = (name: string): string =>
  `"${name}" is read by a method of an object literal, and another name can hold the object ` +
  `after this call. The literal can be used there too, and the method keeps the value "${name}" ` +
  `had when the literal was built. That is not supported yet (change 0166, deviation D-1).`;

const SENTENCES: Record<Exclude<Verdict, 'kept'>, (name: string) => string> = {
  'written by name': writtenAfterwards,
  'written otherwise': writtenElsewhere,
  outlives: outlivesTheCall,
};
