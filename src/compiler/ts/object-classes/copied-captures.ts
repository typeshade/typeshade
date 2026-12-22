import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { wantCell } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { pushDiag } from '../lower/push-diag.js';
import type { StructLookup } from '../optional/values.js';
import { writesOfCalls, writtenPlaces, type WritesOfCalls } from './call-writes.js';
import { buildsOver, holdersOf, lifeOfLiteral, type Builds, type CanHold } from './literal-life.js';
import { isBuiltHere, isGivenAway, isSoleName, type Lowered } from './sole-name.js';
import { eachWrite, placeOf } from './written-while-held.js';

export interface CopiedCapture {
  readonly owner: string;
  readonly irName: string;
  readonly literal: string;
  readonly name: string;
  readonly decl: ts.Node;
  readonly use: ts.Node;
  readonly cellable: boolean;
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

const SELF = 'self_';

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
}

function verdictOf(
  { f, captured, builds }: Question,
  parts: ReadonlySet<string>,
  lowered: Lowered,
  writesOf: WritesOfCalls,
  canHold: CanHold,
  open: ReadonlySet<string> = new Set(),
): Verdict {
  const { funcs } = lowered;
  const holds = (types: Iterable<string>): boolean => [...types].some((t) => parts.has(t));
  const isParam = f.params.some((p) => p.name === captured);
  const isKeptHere = captured !== undefined && !isGivenAway(f, captured, lowered);
  const isSole = captured !== undefined && !isParam && isSoleName(f, captured, lowered);
  const isApart = (root: string | undefined): boolean =>
    root !== undefined &&
    ((isParam && isKeptHere && f.params.some((p) => p.name === root)) ||
      isSoleName(f, root, lowered));
  const life = lifeOfLiteral({
    owner: f,
    captured,
    builds,
    funcs,
    canHold,
    isOtherWrite: ({ root, owners }) => !isSole && holds(owners) && !isApart(root),
    writtenBy: (call) => writtenPlaces(call, lowered, writesOf),
  });
  if (life.isWrittenByName) return 'written by name';
  if (life.isWrittenOtherwise) return 'written otherwise';
  if (isSole || life.leaves === 'not' || !holds(writtenParts(lowered))) return 'kept';
  if (!isParam || !isKeptHere || life.leaves === 'elsewhere') return 'outlives';
  const key = `${f.name} ${captured}`;
  if (open.has(key)) return 'kept';
  const inner = new Set([...open, key]);
  const index = f.params.findIndex((p) => p.name === captured);
  const isKept = callsOf(f, index, funcs).every(
    (q) => verdictOf(q, parts, lowered, writesOf, canHold, inner) === 'kept',
  );
  return isKept ? 'kept' : 'outlives';
}

function callsOf(
  callee: FuncDecl,
  index: number,
  funcs: ReadonlyMap<string, FuncDecl>,
): readonly Question[] {
  return [...funcs.values()].flatMap((f) => {
    const questions: Question[] = [];
    const visit = (e: Expr): void => {
      if (e.op !== 'call' || e.fn !== callee.name) return;
      const arg = e.args[index];
      questions.push({ f, captured: arg && placeOf(arg).root, builds: (x) => x === e });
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
  const lowered = { funcs: new Map(funcs.map((f) => [f.name, f])), structs };
  const inMethod = writtenInMethods(sourceFile, lowered.funcs);
  if (mine.length === 0) return;
  const writesOf = writesOfCalls(lowered);
  for (const copy of mine) {
    const f = lowered.funcs.get(copy.owner);
    if (f === undefined) continue;
    const canHold = holdersOf(copy.literal, structs);
    const builds = buildsOver(copy.irName, canHold);
    const verdict = inMethod.has(copy.decl)
      ? 'written by name'
      : verdictOf({ f, captured: copy.irName, builds }, copy.parts, lowered, writesOf, canHold);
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
