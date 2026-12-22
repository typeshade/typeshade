import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, type ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { wantCell } from '../function-values/cells/registry.js';
import type { LoweringScope } from '../context.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { pushDiag } from '../lower/push-diag.js';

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
  readonly staysInFunction: boolean;
}

const copies = new WeakMap<ts.SourceFile, CopiedCapture[]>();

export function noteCopiedCapture(sourceFile: ts.SourceFile, copy: CopiedCapture): void {
  const mine = copies.get(sourceFile) ?? [];
  mine.push(copy);
  copies.set(sourceFile, mine);
}

export const isObjectType = (t: ShaderType): boolean => t.kind === 'struct' || t.kind === 'array';

export function partsOf(type: ShaderType, scope: LoweringScope): ReadonlySet<string> {
  const parts = new Set<string>();
  const take = (t: ShaderType): void => {
    if (!isObjectType(t) || parts.has(typeKey(t))) return;
    parts.add(typeKey(t));
    if (t.kind === 'array') take(t.elem);
    if (t.kind === 'struct') for (const f of scope.structByName(t.name)?.fields ?? []) take(f.type);
  };
  take(type);
  return parts;
}

function writtenParts(funcs: readonly FuncDecl[]): ReadonlySet<string> {
  const written = new Set<string>();
  const takeOwners = (place: Expr): void => {
    let at = place;
    while (at.op === 'member' || at.op === 'index') {
      at = at.base;
      written.add(typeKey(at.type));
    }
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'assign' || s.s === 'assignOp') takeOwners(s.target);
    const visit = (e: Expr): void => {
      if (e.op !== 'call' || e.declRef === undefined) return;
      const params = (e.declRef as FuncDecl).params;
      e.args.forEach((a, i) => {
        if (params[i]?.mode !== 'inout') return;
        written.add(typeKey(a.type));
        takeOwners(a);
      });
    };
    eachStmtExpr(s, (e) => eachExpr(e, visit), walk);
  };
  for (const f of funcs) if (classFunctionOf(f)?.kind !== 'ctor') f.body.forEach(walk);
  return written;
}

function placeRoot(e: Expr): string | undefined {
  let at = e;
  while (at.op === 'member' || at.op === 'index') at = at.base;
  return at.op === 'varref' || at.op === 'param' ? at.name : undefined;
}

interface Site {
  readonly at: number;
  readonly loops: readonly number[];
}

interface Life {
  made?: Site;
  declared?: Site;
  readonly writes: Site[];
}

function lifeOf(body: readonly Stmt[], irName: string, literal: string): Life {
  const life: Life = { writes: [] };
  let at = 0;
  const walk = (s: Stmt, loops: readonly number[]): void => {
    const site: Site = { at: ++at, loops };
    const inner = s.s === 'for' ? [...loops, site.at] : loops;
    if ((s.s === 'let' || s.s === 'var') && s.name === irName) life.declared ??= site;
    if ((s.s === 'assign' || s.s === 'assignOp') && placeRoot(s.target) === irName)
      life.writes.push(site);
    const visit = (e: Expr): void => {
      if (e.op === 'construct' && e.type.kind === 'struct' && e.type.name === literal)
        life.made ??= site;
      if (e.op !== 'call' || e.declRef === undefined) return;
      const params = (e.declRef as FuncDecl).params;
      const written = e.args.some((a, i) => params[i]?.mode === 'inout' && placeRoot(a) === irName);
      if (written) life.writes.push(site);
    };
    eachStmtExpr(
      s,
      (e) => eachExpr(e, visit),
      (b) => walk(b, inner),
    );
  };
  for (const s of body) walk(s, []);
  return life;
}

function canBeWrittenAfter(copy: CopiedCapture, owner: FuncDecl): boolean {
  const { made, declared, writes } = lifeOf(owner.body, copy.irName, copy.literal);
  if (made === undefined) return writes.length > 0;
  const runsAgain = (w: Site): boolean =>
    w.loops.some((l) => made.loops.includes(l) && declared?.loops.includes(l) !== true);
  return writes.some((w) => w.at >= made.at || (runsAgain(w) && !copy.staysInFunction));
}

const holdsNoObject = (t: ShaderType): boolean =>
  t.kind === 'void' || t.kind === 'scalar' || t.kind === 'vec' || t.kind === 'mat';

function canOutliveTheCall(copy: CopiedCapture, owner: FuncDecl): boolean {
  if (copy.staysInFunction) return false;
  return !holdsNoObject(owner.ret) || owner.params.some((p) => p.mode === 'inout');
}

export function settleCopiedCaptures(
  sourceFile: ts.SourceFile,
  funcs: readonly FuncDecl[],
  diagnostics: TsCompilerDiagnostic[],
): void {
  const mine = copies.get(sourceFile) ?? [];
  copies.delete(sourceFile);
  if (mine.length === 0) return;
  const changed = writtenParts(funcs);
  for (const copy of mine) {
    const owner = funcs.find((f) => f.name === copy.owner);
    if (owner === undefined) continue;
    const written = canBeWrittenAfter(copy, owner);
    if (written && copy.cellable) wantCell(sourceFile, copy.decl);
    else if (written) refuse(copy, writtenAfterwards(copy.name), sourceFile, diagnostics);
    else if (
      copy.isCallersObject &&
      canOutliveTheCall(copy, owner) &&
      [...copy.parts].some((p) => changed.has(p))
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

const outlivesTheCall = (name: string): string =>
  `"${name}" is read by a method of an object literal, and it is the caller's object. The ` +
  `literal can be used after this call, where the caller can change "${name}", and the ` +
  `method keeps the value it had. That is not supported yet (change 0166, deviation D-1).`;
