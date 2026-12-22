import type ts from 'typescript'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { collectLocals } from '../../core/passes/opt/expr-utils.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from './diagnostic.js';

type Call = Extract<Expr, { op: 'call' }>;
type Write = Extract<Stmt, { s: 'assign' | 'assignOp' }>;

interface Path {
  readonly root: string;
  readonly steps: readonly string[];
}

const ANY_INDEX = '[]';
const PLACE_TEXT = /^(?:\+\+|--)?\s*([\w$]+(?:\s*\.\s*[\w$]+|\[[^\]]*\])*)/;

const holdsParts = (t: ShaderType): boolean =>
  t.kind === 'array' ||
  t.kind === 'struct' ||
  t.kind === 'vec' ||
  t.kind === 'vec64' ||
  t.kind === 'mat';

function pathOf(e: Expr): Path | undefined {
  if (e.op === 'varref' || e.op === 'param') return { root: e.name, steps: [] };
  if (e.op !== 'member' && e.op !== 'index') return undefined;
  const base = pathOf(e.base);
  if (base === undefined) return undefined;
  const step =
    e.op === 'member' ? `.${e.field}` : e.idx.op === 'lit' ? `[${String(e.idx.value)}]` : ANY_INDEX;
  return { root: base.root, steps: [...base.steps, step] };
}

const isIndex = (step: string): boolean => step.startsWith('[');

const sameStep = (a: string, b: string): boolean =>
  a === b || (isIndex(a) && isIndex(b) && (a === ANY_INDEX || b === ANY_INDEX));

const holds = (outer: Path, inner: Path): boolean =>
  outer.root === inner.root &&
  outer.steps.length <= inner.steps.length &&
  outer.steps.every((step, i) => sameStep(step, inner.steps[i]!));

const isWrite = (s: Stmt): s is Write => s.s === 'assign' || s.s === 'assignOp';

function eachStatement(body: readonly Stmt[], visit: (s: Stmt) => void): void {
  const step = (s: Stmt): void => {
    visit(s);
    eachStmtExpr(s, () => undefined, step);
  };
  body.forEach(step);
}

function eachCall(s: Stmt, visit: (x: Call) => void): void {
  eachStmtExpr(s, (e) =>
    eachExpr(e, (x) => {
      if (x.op === 'call') visit(x);
    }),
  );
}

class Replacements {
  private readonly byFunction = new Map<string, Map<string, Path>>();
  private readonly functions: ReadonlyMap<string, FuncDecl>;

  constructor(m: ModuleDecl) {
    this.functions = new Map(m.funcs.map((f) => [f.name, f]));
    const owned = new Map(m.funcs.map((f) => [f.name, ownedNames(f)]));
    for (const f of m.funcs) this.byFunction.set(f.name, new Map());
    for (let grew = true; grew;) {
      grew = false;
      for (const f of m.funcs)
        eachStatement(f.body, (s) => {
          for (const p of [...wholeWrites(s), ...this.madeBy(s)])
            if (!owned.get(f.name)!.has(p.root) && this.add(f.name, p)) grew = true;
        });
    }
  }

  madeBy(s: Stmt): Path[] {
    const made: Path[] = [];
    eachCall(s, (x) => {
      const callee = this.functions.get(x.fn);
      for (const p of this.byFunction.get(x.fn)?.values() ?? []) {
        const at = callee!.params.findIndex((q) => q.name === p.root);
        const into = at < 0 ? { root: p.root, steps: [] } : x.args[at] && pathOf(x.args[at]);
        if (into !== undefined) made.push({ root: into.root, steps: [...into.steps, ...p.steps] });
      }
    });
    return made;
  }

  private add(fn: string, p: Path): boolean {
    const known = this.byFunction.get(fn)!;
    const key = p.root + p.steps.join('');
    if (known.has(key)) return false;
    known.set(key, p);
    return true;
  }
}

function ownedNames(f: FuncDecl): ReadonlySet<string> {
  const names = new Set(f.params.filter((p) => p.mode !== 'inout').map((p) => p.name));
  collectLocals(f.body, names);
  return names;
}

function wholeWrites(s: Stmt): Path[] {
  const path = isWrite(s) && holdsParts(s.target.type) ? pathOf(s.target) : undefined;
  return path === undefined ? [] : [path];
}

type Binding = Extract<Stmt, { s: 'let' }>;

const sameSpan = (a: Stmt, b: Stmt): boolean =>
  a.span !== undefined && a.span.start === b.span?.start && a.span.length === b.span.length;

function swizzleSource(s: Write, bound: ReadonlyMap<string, Binding>): Stmt | undefined {
  if (s.expr.op !== 'member' || s.expr.base.op !== 'varref') return undefined;
  const from = bound.get(s.expr.base.name);
  return from !== undefined && sameSpan(from, s) ? from : undefined;
}

export function refuseReplacedPlaces(
  m: ModuleDecl,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const replacements = new Replacements(m);
  for (const f of m.funcs) {
    const bound = new Map<string, Binding>();
    let refused: Stmt | undefined;
    eachStatement(f.body, (s) => {
      if (s.s === 'let') bound.set(s.name, s);
      if (!isWrite(s) || (s.target.op !== 'member' && s.target.op !== 'index')) return;
      const holder = pathOf(s.target.base);
      if (holder === undefined) return;
      const source = swizzleSource(s, bound);
      const made = [...replacements.madeBy(s), ...(source ? replacements.madeBy(source) : [])];
      if (!made.some((p) => holds(p, holder))) return;
      if (refused !== undefined && sameSpan(refused, s)) return;
      refused = s;
      const text = sourceFile.text.slice(s.span?.start ?? 0);
      const place = s.span === undefined ? undefined : PLACE_TEXT.exec(text)?.[1];
      const message =
        `${place === undefined ? 'A place' : `"${place}"`} is written here, and a call in this ` +
        `statement replaces the object or the vector that holds it. TypeScript writes into the ` +
        `one from before the call, which is not supported yet.`;
      diagnostics.push(
        diagnosticAtSpan(sourceFile, s.span, sourceFile, message, TS_CODES.UNSUPPORTED),
      );
    });
  }
}
