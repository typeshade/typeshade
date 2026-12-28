import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { fileRunTable } from '../source-file/run-state.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { cellIndexName } from '../function-values/cells/index-names.js';
import { SELF } from '../function-values/cells/objects.js';
import { celledIn, wantCell } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { pushDiag } from '../lower/push-diag.js';
import type { StructLookup } from '../optional/values.js';
import { writesOfCalls, type WritesOfCalls } from './param-writes.js';
import { holdersOf, type CanHold } from './holders.js';
import type { CapturedObject } from './flow-question.js';
import { flowOf } from './literal-flow.js';
import { PASS_IT } from './pass-it.js';
import { fieldsReadOf, type FieldsRead } from './read-fields.js';
import { capturesByField } from './registry.js';
import { givingOf, isBuiltHere } from './sole-name.js';
import type { Lowered, Named } from './known-uses.js';
import { eachWrite, placeOf } from './lowered-places.js';

export interface CopiedCapture {
  readonly owner: string;
  readonly irName: string;
  readonly name: string;
  readonly decl: Node;
  readonly use: Node;
  readonly cellable: boolean;
  readonly isInCell: boolean;
  readonly parts: ReadonlySet<string>;
}

export interface CaptureInMethod {
  readonly method: string;
  readonly irName: string;
  readonly decl: Node;
}

const inMethods = fileRunTable<CaptureInMethod[]>();

export function noteCaptureInMethod(sourceFile: SourceFile, capture: CaptureInMethod): void {
  const mine = inMethods.get(sourceFile) ?? [];
  mine.push(capture);
  inMethods.set(sourceFile, mine);
}

const copies = fileRunTable<CopiedCapture[]>();

export function noteCopiedCapture(sourceFile: SourceFile, copy: CopiedCapture): void {
  const mine = copies.get(sourceFile) ?? [];
  mine.push(copy);
  copies.set(sourceFile, mine);
}

interface InMethods {
  readonly written: ReadonlySet<Node>;
  readonly read: ReadonlyMap<Node, FieldsRead>;
  readonly names: ReadonlyMap<Node, readonly Named[]>;
}

function usesInMethods(sourceFile: SourceFile, funcs: ReadonlyMap<string, FuncDecl>): InMethods {
  const written = new Set<Node>();
  const read = new Map<Node, FieldsRead>();
  const names = new Map<Node, Named[]>();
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
    const isNew = buildsAlone(f, lowered);
    eachWrite(f.body, lowered.funcs, ({ root, owners }) => {
      if (!isNew || root !== SELF) owners.forEach((t) => written.add(t));
    });
  }
  return written;
}

type Verdict = 'kept' | 'written by name' | 'outlives';

interface Asked {
  readonly isFieldOfOuterLiteral: boolean;
  readonly parts: ReadonlySet<string>;
  readonly lowered: Lowered;
  readonly writesOf: WritesOfCalls;
  readonly canHold: CanHold;
}

function verdictOf(
  f: FuncDecl,
  object: CapturedObject,
  builds: (e: Expr) => boolean,
  { isFieldOfOuterLiteral, parts, lowered, writesOf, canHold }: Asked,
): Verdict {
  const ifWritten = (): Verdict =>
    [...writtenParts(lowered)].some((t) => parts.has(t)) ? 'outlives' : 'kept';
  const giving = givingOf(f, object.name, lowered);
  const isKnown = isFieldOfOuterLiteral || isBuiltHere(f, object.name, lowered);
  if (giving === 'away' || !isKnown) return ifWritten();
  const flow = flowOf({ f, object, builds, canHold, lowered, writesOf });
  if (!flow.isBuilt || (giving === 'in the result' && flow.leaves)) return ifWritten();
  return flow.isStale ? 'written by name' : 'kept';
}

export function settleCopiedCaptures(
  sourceFile: SourceFile,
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
  const isRefused = diagnostics.some((d) => d.category === 'error');
  const writesOf = writesOfCalls(lowered);
  const canHold = holdersOf(lowered.captures, structs);
  for (const copy of mine) {
    const f = lowered.funcs.get(copy.owner);
    if (f === undefined) continue;
    const { isInCell, irName } = copy;
    const builds = buildsOver(isInCell ? cellIndexName(irName) : irName, canHold);
    const outer = inMethod.names.get(copy.decl) ?? [];
    const object = {
      name: irName,
      reads: inMethod.read.get(copy.decl),
      isInCell,
      copies: outer,
    };
    const answer = verdictOf(f, object, builds, {
      isFieldOfOuterLiteral: outer.some((n) => n.f === f && n.name === irName),
      parts: copy.parts,
      lowered: { ...lowered, ownCell: isInCell ? copy.decl : undefined },
      writesOf,
      canHold,
    });
    const isWritten = answer === 'kept' && !isInCell && inMethod.written.has(copy.decl);
    const verdict = isWritten ? 'written by name' : answer;
    if (verdict === 'kept') continue;
    const isMadeACell = !isInCell && celledIn(f.name).has(irName);
    const canFollow = verdict === 'written by name' || isMadeACell;
    if (canFollow && copy.cellable && isBuiltIn(f, builds)) wantCell(sourceFile, copy.decl);
    else if (!isRefused) refuse(copy, SENTENCES[verdict](copy.name), sourceFile, diagnostics);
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
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(diagnostics, sourceFile, copy.use, message, TS_CODES.UNSUPPORTED);
}

export const writtenAfterwards = (name: string): string =>
  `"${name}" is read by a method of an object literal, and it is written after the ` +
  `literal exists. A method keeps the value "${name}" had when the literal was ` +
  `built, and a variable that changes later is not supported yet (change 0166, ` +
  `deviation D-1). ${PASS_IT}`;

const outlivesTheCall = (name: string): string =>
  `"${name}" is used by a method of an object literal, and another name can hold the object ` +
  `after this call. The literal has its own copy of the object, so a write on one side does not ` +
  `reach the other. That is not supported yet (change 0166, deviation D-1). ${PASS_IT}`;

const SENTENCES: Record<Exclude<Verdict, 'kept'>, (name: string) => string> = {
  'written by name': writtenAfterwards,
  outlives: outlivesTheCall,
};
