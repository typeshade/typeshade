import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { wantCell } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { pushDiag } from '../lower/push-diag.js';
import type { StructLookup } from '../optional/values.js';
import { buildsOver, holdersOf, lifeOfLiteral, type Builds, type CanHold } from './literal-life.js';
import { eachWrite, ownStorage, placeOf, sharedPartsWrittenBy } from './written-while-held.js';

export interface CopiedCapture {
  readonly owner: string;
  readonly irName: string;
  readonly literal: string;
  readonly name: string;
  readonly decl: ts.Node;
  readonly use: ts.Node;
  readonly cellable: boolean;
  readonly isCallersObject: boolean;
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

export const isStructOrArray = (t: ShaderType): boolean =>
  t.kind === 'struct' || t.kind === 'array';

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

function buildsAlone(f: FuncDecl): boolean {
  let handsOn = false;
  const visit = (e: Expr): void => {
    if (e.op === 'call' && e.args.some((a) => placeOf(a).root === SELF)) handsOn = true;
  };
  const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  f.body.forEach(walk);
  return classFunctionOf(f)?.kind === 'ctor' && !handsOn;
}

function writtenParts(funcs: ReadonlyMap<string, FuncDecl>): ReadonlySet<string> {
  const written = new Set<string>();
  for (const f of funcs.values()) {
    if (f.span === undefined) continue;
    const isNew = buildsAlone(f);
    eachWrite(f.body, funcs, ({ root, owners }) => {
      if (!isNew || root !== SELF) owners.forEach((t) => written.add(t));
    });
  }
  return written;
}

function isWrittenByACaller(
  callee: FuncDecl,
  param: string,
  parts: ReadonlySet<string>,
  funcs: ReadonlyMap<string, FuncDecl>,
  canHold: CanHold,
  open: ReadonlySet<string> = new Set(),
): boolean {
  const key = `${callee.name} ${param}`;
  const index = callee.params.findIndex((p) => p.name === param);
  if (index < 0 || open.has(key)) return true;
  const inner = new Set([...open, key]);
  return [...funcs.values()].some((caller) => {
    const roots = new Set<string | undefined>();
    const visit = (e: Expr): void => {
      if (e.op !== 'call' || e.fn !== callee.name) return;
      const arg = e.args[index];
      if (arg !== undefined && !isNewObject(arg, funcs)) roots.add(placeOf(arg).root);
    };
    const walk = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
    caller.body.forEach(walk);
    if (roots.size === 0) return false;
    const shared = sharedPartsWrittenBy(caller.name, funcs);
    if ([...parts].some((p) => shared.has(p))) return true;
    return [...roots].some((root) => {
      if (root === undefined || !ownStorage(caller).has(root)) return true;
      const builds: Builds = (e) =>
        e.op === 'call' && e.fn === callee.name && placeOf(e.args[index]!).root === root;
      const life = lifeOfLiteral(caller, root, builds, funcs, canHold);
      if (life.isWrittenMeanwhile) return true;
      if (life.leaves === 'not' || !caller.params.some((p) => p.name === root)) return false;
      return (
        life.leaves === 'elsewhere' ||
        isWrittenByACaller(caller, root, parts, funcs, canHold, inner)
      );
    });
  });
}

function isNewObject(e: Expr, funcs: ReadonlyMap<string, FuncDecl>): boolean {
  if (!isStructOrArray(e.type)) return true;
  if (e.op !== 'construct' && e.op !== 'call') return false;
  const maker = e.op === 'call' ? funcs.get(e.fn) : undefined;
  if (e.op === 'call' && (maker === undefined || classFunctionOf(maker)?.kind !== 'ctor'))
    return false;
  return e.args.every((a) => isNewObject(a, funcs));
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
  const inMethod = writtenInMethods(sourceFile, byName);
  if (mine.length === 0) return;
  const changed = writtenParts(byName);
  for (const copy of mine) {
    const owner = byName.get(copy.owner);
    if (owner === undefined) continue;
    const canHold = holdersOf(copy.literal, structs);
    const builds = buildsOver(copy.irName, canHold);
    const life = lifeOfLiteral(owner, copy.irName, builds, byName, canHold);
    const holds = (types: ReadonlySet<string>): boolean =>
      [...copy.parts].some((p) => types.has(p));
    const written = inMethod.has(copy.decl) || life.isWrittenMeanwhile;
    if (written && copy.cellable && life.isKnown) wantCell(sourceFile, copy.decl);
    else if (written) refuse(copy, writtenAfterwards(copy.name), sourceFile, diagnostics);
    else if (copy.isCallersObject && holds(sharedPartsWrittenBy(copy.owner, byName)))
      refuse(copy, writtenElsewhere(copy.name), sourceFile, diagnostics);
    else if (
      copy.isCallersObject &&
      life.leaves !== 'not' &&
      holds(changed) &&
      (life.leaves === 'elsewhere' ||
        isWrittenByACaller(owner, copy.irName, copy.parts, byName, canHold))
    )
      refuse(copy, outlivesTheCall(copy.name), sourceFile, diagnostics);
  }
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
  `"${name}" is read by a method of an object literal, and it is the caller's object. A ` +
  `function that runs after the literal exists can write the object under another name, and ` +
  `the method keeps the value it had. That is not supported yet (change 0166, deviation D-1).`;

const outlivesTheCall = (name: string): string =>
  `"${name}" is read by a method of an object literal, and it is the caller's object. The ` +
  `literal can be used after this call, where the caller can change "${name}", and the ` +
  `method keeps the value it had. That is not supported yet (change 0166, deviation D-1).`;
