import ts from 'typescript'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { collectLocals } from '../../core/passes/opt/expr-utils.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from './diagnostic.js';
import { isPlainWrite, writtenPlaceText } from './replaced-place/place-text.js';

type Call = Extract<Expr, { op: 'call' }>;
type Write = Extract<Stmt, { s: 'assign' | 'assignOp' }>;
type Binding = Extract<Stmt, { s: 'let' | 'var' }>;
type RootKind = 'module' | 'reference' | 'own';

interface Path {
  readonly kind: RootKind;
  readonly root: string;
  readonly steps: readonly string[];
}

const ANY_INDEX = '[]';

const isValueHolder = (t: ShaderType): boolean =>
  t.kind === 'vec' || t.kind === 'vec64' || t.kind === 'mat';

const holdsParts = (t: ShaderType): boolean =>
  isValueHolder(t) || t.kind === 'array' || t.kind === 'struct';

const isIndex = (step: string): boolean => step.startsWith('[');

const sameStep = (a: string, b: string): boolean =>
  a === b || (isIndex(a) && isIndex(b) && (a === ANY_INDEX || b === ANY_INDEX));

const holds = (outer: Path, inner: Path): boolean =>
  outer.kind === inner.kind &&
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

function eachCallIn(e: Expr, visit: (x: Call) => void): void {
  eachExpr(e, (x) => {
    if (x.op === 'call') visit(x);
  });
}

class Scope {
  private readonly references: ReadonlySet<string>;
  private readonly own: ReadonlySet<string>;

  constructor(
    f: FuncDecl,
    private readonly constants: ReadonlyMap<string, unknown>,
  ) {
    this.references = new Set(f.params.filter((p) => p.mode === 'inout').map((p) => p.name));
    const own = new Set(f.params.filter((p) => p.mode !== 'inout').map((p) => p.name));
    collectLocals(f.body, own);
    this.own = own;
  }

  pathOf(e: Expr): Path | undefined {
    if (e.op === 'varref' || e.op === 'param')
      return { kind: this.kindOf(e.name), root: e.name, steps: [] };
    if (e.op !== 'member' && e.op !== 'index') return undefined;
    const base = this.pathOf(e.base);
    if (base === undefined) return undefined;
    const step = e.op === 'member' ? `.${e.field}` : this.indexStep(e.idx);
    return { ...base, steps: [...base.steps, step] };
  }

  private kindOf(name: string): RootKind {
    if (this.references.has(name)) return 'reference';
    return this.own.has(name) ? 'own' : 'module';
  }

  private indexStep(idx: Expr): string {
    const value =
      idx.op === 'lit'
        ? idx.value
        : idx.op === 'constref'
          ? this.constants.get(idx.name)
          : undefined;
    return typeof value === 'number' ? `[${value}]` : ANY_INDEX;
  }
}

class Replacements {
  private readonly byFunction = new Map<string, Map<string, Path>>();
  private readonly functions: ReadonlyMap<string, FuncDecl>;
  private readonly scopes: ReadonlyMap<string, Scope>;

  constructor(m: ModuleDecl) {
    const constants = new Map(m.consts.map((c) => [c.name, c.cpuValue]));
    this.functions = new Map(m.funcs.map((f) => [f.name, f]));
    this.scopes = new Map(m.funcs.map((f) => [f.name, new Scope(f, constants)]));
    for (const f of m.funcs) this.byFunction.set(f.name, new Map());
    for (let grew = true; grew;) {
      grew = false;
      for (const f of m.funcs) if (this.follow(f)) grew = true;
    }
  }

  scopeOf(f: FuncDecl): Scope {
    return this.scopes.get(f.name)!;
  }

  madeIn(e: Expr, scope: Scope): Path[] {
    const made: Path[] = [];
    eachCallIn(e, (x) => {
      const params = this.functions.get(x.fn)?.params ?? [];
      for (const p of this.byFunction.get(x.fn)?.values() ?? []) {
        const arg =
          p.kind === 'module' ? undefined : x.args[params.findIndex((q) => q.name === p.root)];
        const into = p.kind === 'module' ? { ...p, steps: [] } : arg && scope.pathOf(arg);
        if (into !== undefined) made.push({ ...into, steps: [...into.steps, ...p.steps] });
      }
    });
    return made;
  }

  private follow(f: FuncDecl): boolean {
    const scope = this.scopeOf(f);
    let grew = false;
    const add = (p: Path | undefined): void => {
      if (p !== undefined && p.kind !== 'own' && this.add(f.name, p)) grew = true;
    };
    eachStatement(f.body, (s) => {
      if (isWrite(s) && holdsParts(s.target.type)) add(scope.pathOf(s.target));
      eachStmtExpr(
        s,
        (e) => this.madeIn(e, scope).forEach(add),
        () => undefined,
      );
    });
    return grew;
  }

  private add(fn: string, p: Path): boolean {
    const known = this.byFunction.get(fn)!;
    const key = `${p.kind} ${p.root}${p.steps.join('')}`;
    if (known.has(key)) return false;
    known.set(key, p);
    return true;
  }
}

const sameSpan = (a: Stmt, b: Stmt): boolean =>
  a.span !== undefined && a.span.start === b.span?.start && a.span.length === b.span.length;

class Temporaries {
  private made: Binding[] = [];

  constructor(private readonly sourceFile: ts.SourceFile) {}

  note(s: Stmt): void {
    if (this.made.length > 0 && !sameSpan(this.made[0]!, s)) this.made = [];
    if (s.s === 'let' || s.s === 'var') this.made.push(s);
  }

  of(s: Write): Expr[] {
    if (this.made.length === 0 || !sameSpan(this.made[0]!, s)) return [];
    const from = s.expr.op === 'member' && s.expr.base.op === 'varref' ? s.expr.base.name : '';
    const isWhole = isPlainWrite(this.sourceFile, s.span);
    return this.made.flatMap((b) => {
      const value = b.s === 'let' ? b.expr : b.init;
      return value !== undefined && (isWhole || b.name === from) ? [value] : [];
    });
  }
}

function sentence(place: string | undefined, holder: ShaderType): string {
  const start = `${place === undefined ? 'A place' : `"${place}"`} is written here, and a call in this statement may replace`;
  if (!isValueHolder(holder))
    return (
      `${start} the object that holds it. TypeScript writes into the object from before the ` +
      `call, which is not supported yet.`
    );
  const name = holder.kind === 'mat' ? 'matrix' : 'vector';
  return (
    `${start} the ${name} that holds it. TypeScript writes into the ${name} from before the ` +
    `call, and WGSL into the new one.`
  );
}

export function refuseReplacedPlaces(
  m: ModuleDecl,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const replacements = new Replacements(m);
  for (const f of m.funcs) {
    const scope = replacements.scopeOf(f);
    const temporaries = new Temporaries(sourceFile);
    const replaces = (calls: Expr, holder: Expr): boolean => {
      const path = scope.pathOf(holder);
      return path !== undefined && replacements.madeIn(calls, scope).some((p) => holds(p, path));
    };
    const indexReplaces = (e: Expr): boolean =>
      (e.op === 'index' && replaces(e.idx, e.base)) ||
      ((e.op === 'index' || e.op === 'member') && indexReplaces(e.base));
    let refused: Stmt | undefined;
    eachStatement(f.body, (s) => {
      temporaries.note(s);
      if (!isWrite(s) || (s.target.op !== 'member' && s.target.op !== 'index')) return;
      const holder = s.target.base;
      const fromRight = [s.expr, ...temporaries.of(s)].some((e) => replaces(e, holder));
      if (!fromRight && !indexReplaces(s.target)) return;
      if (refused !== undefined && sameSpan(refused, s)) return;
      refused = s;
      const message = sentence(writtenPlaceText(sourceFile, s.span), holder.type);
      diagnostics.push(
        diagnosticAtSpan(sourceFile, s.span, sourceFile, message, TS_CODES.UNSUPPORTED),
      );
    });
  }
}
