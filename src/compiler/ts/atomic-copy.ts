import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import type { ShaderType } from '../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { fnEffectsOf, fnWrites, SYNC_WRITE, type FnWrites } from '../../core/passes/effects.js';
import { authorTypeText } from './written-context.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from './diagnostic.js';
import { holdsAtomic } from './module-vars/atomic-holders.js';

type Call = Extract<Expr, { op: 'call' }>;

const isPlace = (e: Expr): boolean =>
  e.op === 'varref' ||
  e.op === 'param' ||
  ((e.op === 'member' || e.op === 'index') && isPlace(e.base));

const spanIn = (e: Expr): SourceSpan | undefined => ('span' in e ? e.span : undefined);

const rootOf = (e: Expr): string | undefined => {
  if (e.op === 'member' || e.op === 'index') return rootOf(e.base);
  return e.op === 'varref' || e.op === 'param' ? e.name : undefined;
};

function argumentsInPlace(call: Call, callee: FuncDecl, writes: FnWrites): Expr[] {
  const outside = fnEffectsOf(call.fn, writes).outside;
  const isWritten = (at: number): boolean => callee.params[at]?.mode === 'inout';
  return call.args.filter((arg, at) => {
    if (isWritten(at)) return true;
    const root = rootOf(arg);
    if (root === undefined || outside.has(root) || outside.has(SYNC_WRITE)) return false;
    return !call.args.some((other, j) => j !== at && isWritten(j) && rootOf(other) === root);
  });
}

function assignedNames(f: FuncDecl): ReadonlySet<string> {
  const names = new Set<string>();
  const visit = (s: Stmt): void => {
    if (s.s === 'assign' && s.target.op === 'varref') names.add(s.target.name);
    eachStmtExpr(s, () => {}, visit);
  };
  f.body.forEach(visit);
  return names;
}

const refusedWithin = (
  span: SourceSpan | undefined,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean =>
  span !== undefined &&
  diagnostics.some(
    (d) =>
      d.category === 'error' &&
      d.start < span.start + span.length &&
      span.start < d.start + d.length,
  );

export const atomicCopyDiagnostic = (
  type: ShaderType,
  sourceFile: SourceFile,
  span: SourceSpan | undefined,
  node?: Node,
): TsCompilerDiagnostic =>
  diagnosticAtSpan(
    sourceFile,
    span,
    node,
    `A value of type ${authorTypeText(type)} holds an atomic, so it cannot be copied whole: ` +
      `an atomic is read and written only by the atomic builtins. Copy its other parts one by ` +
      `one, and use atomicLoad and atomicStore for the atomic.`,
    TS_CODES.UNSUPPORTED,
  );

export function refuseAtomicCopies(
  m: ModuleDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const holds = (t: ShaderType): boolean => holdsAtomic(t, (name) => structs.get(name));
  if (![...m.bindings, ...(m.vars ?? [])].some((d) => holds(d.type))) return;
  const funcs = new Map(m.funcs.map((f) => [f.name, f]));
  const writes = fnWrites(m);
  const report = (type: ShaderType, span: SourceSpan | undefined): void => {
    if (refusedWithin(span, diagnostics)) return;
    diagnostics.push(atomicCopyDiagnostic(type, sourceFile, span));
  };
  const check = (s: Stmt, outer: SourceSpan | undefined, assigned: ReadonlySet<string>): void => {
    const span = s.span ?? outer;
    if ((s.s === 'let' || s.s === 'var') && assigned.has(s.name)) return;
    const inPlace = new Set<Expr>();
    const argumentOf = new Map<Expr, FuncDecl>();
    if (s.s === 'assign' && s.target.type.kind !== 'atomic' && holds(s.target.type))
      report(s.target.type, span);
    if (s.s === 'assign') inPlace.add(s.target);
    const note = (e: Expr): void => {
      if (e.op === 'member' || e.op === 'index') inPlace.add(e.base);
      if (e.op === 'call' && e.fn === 'arrayLength') inPlace.add(e.args[0]!);
      const callee = e.op === 'call' ? funcs.get(e.fn) : undefined;
      if (callee !== undefined)
        for (const arg of argumentsInPlace(e as Call, callee, writes)) inPlace.add(arg);
      if (callee !== undefined) for (const arg of (e as Call).args) argumentOf.set(arg, callee);
    };
    const visit = (e: Expr): void => {
      if (e.type.kind === 'atomic' || !holds(e.type)) return;
      if (inPlace.has(e) && isPlace(e)) return;
      if (e.op === 'call' && funcs.has(e.fn)) return;
      report(e.type, span ?? spanIn(e) ?? argumentOf.get(e)?.body[0]?.span);
    };
    eachStmtExpr(
      s,
      (root) => {
        eachExpr(root, note);
        eachExpr(root, visit);
      },
      (inner) => check(inner, span, assigned),
    );
  };
  for (const f of m.funcs) {
    const assigned = assignedNames(f);
    for (const s of f.body) check(s, undefined, assigned);
  }
}
