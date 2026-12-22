import type ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { wantCell } from '../function-values/cells/registry.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { pushDiag } from '../lower/push-diag.js';
import { eachWrite, paramsOf, placeOf, sharedPartsWrittenBy } from './written-while-held.js';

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

function writtenParts(funcs: ReadonlyMap<string, FuncDecl>): ReadonlySet<string> {
  const written = new Set<string>();
  for (const f of funcs.values())
    if (classFunctionOf(f)?.kind !== 'ctor')
      eachWrite(f.body, funcs, ({ owners }) => owners.forEach((t) => written.add(t)));
  return written;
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

function lifeOf(
  body: readonly Stmt[],
  irName: string,
  literal: string,
  funcs: ReadonlyMap<string, FuncDecl>,
): Life {
  const life: Life = { writes: [] };
  let at = 0;
  const walk = (s: Stmt, loops: readonly number[]): void => {
    const site: Site = { at: ++at, loops };
    const inner = s.s === 'for' ? [...loops, site.at] : loops;
    if ((s.s === 'let' || s.s === 'var') && s.name === irName) life.declared ??= site;
    if ((s.s === 'assign' || s.s === 'assignOp') && placeOf(s.target).root === irName)
      life.writes.push(site);
    const visit = (e: Expr): void => {
      if (e.op === 'construct' && e.type.kind === 'struct' && e.type.name === literal)
        life.made ??= site;
      if (e.op !== 'call') return;
      const params = paramsOf(e, funcs);
      const written = e.args.some(
        (a, i) => params[i]?.mode === 'inout' && placeOf(a).root === irName,
      );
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

function canBeWrittenAfter(
  copy: CopiedCapture,
  owner: FuncDecl,
  funcs: ReadonlyMap<string, FuncDecl>,
): boolean {
  const { made, declared, writes } = lifeOf(owner.body, copy.irName, copy.literal, funcs);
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
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const changed = writtenParts(byName);
  for (const copy of mine) {
    const owner = byName.get(copy.owner);
    if (owner === undefined) continue;
    const holds = (types: ReadonlySet<string>): boolean =>
      [...copy.parts].some((p) => types.has(p));
    const written =
      canBeWrittenAfter(copy, owner, byName) ||
      (copy.isCallersObject && holds(sharedPartsWrittenBy(copy.owner, byName)));
    if (written && copy.cellable) wantCell(sourceFile, copy.decl);
    else if (written) refuse(copy, writtenAfterwards(copy.name), sourceFile, diagnostics);
    else if (copy.isCallersObject && canOutliveTheCall(copy, owner) && holds(changed))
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
