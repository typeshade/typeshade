import type { SourceFile } from 'typescript/ast'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import type { ShaderType } from '../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { collectLocals } from '../../core/passes/opt/expr-utils.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from './diagnostic.js';
import { writtenPlaceText } from './replaced-place/place-text.js';
import { eachSpanned, sameSpan, Temporaries, type Write } from './replaced-place/temporaries.js';

type Call = Extract<Expr, { op: 'call' }>;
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

  madeBy(body: readonly Stmt[], scope: Scope): Path[] {
    const made: Path[] = [];
    eachStatement(body, (s) => {
      const path = isWrite(s) && holdsParts(s.target.type) ? scope.pathOf(s.target) : undefined;
      if (path !== undefined) made.push(path);
      eachStmtExpr(
        s,
        (e) => made.push(...this.madeIn(e, scope)),
        () => undefined,
      );
    });
    return made;
  }

  private follow(f: FuncDecl): boolean {
    const scope = this.scopeOf(f);
    let grew = false;
    const add = (p: Path): void => {
      if (p.kind !== 'own' && this.add(f.name, p)) grew = true;
    };
    this.madeBy(f.body, scope).forEach(add);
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
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const replacements = new Replacements(m);
  for (const f of m.funcs) {
    const scope = replacements.scopeOf(f);
    const temporaries = new Temporaries(f.body);
    const refused: SourceSpan[] = [];
    eachSpanned(f.body, (s, span, { unit }) => {
      if (!isWrite(s) || (s.target.op !== 'member' && s.target.op !== 'index')) return;
      const replaces = (values: readonly Expr[], held: Expr): boolean => {
        const path = scope.pathOf(held);
        if (path === undefined) return false;
        const made = [
          ...values.flatMap((v) => replacements.madeIn(v, scope)),
          ...replacements.madeBy(temporaries.statementsBehind(values), scope),
        ];
        return made.some((p) => holds(p, path));
      };
      const indexReplaces = (e: Expr): boolean =>
        (e.op === 'index' && replaces(temporaries.indexValuesOf(s, e.idx, span), e.base)) ||
        ((e.op === 'index' || e.op === 'member') && indexReplaces(e.base));
      const holder = s.target.base;
      const before = [...temporaries.valuesOf(s, span, unit), ...temporaries.movedAheadOf(s, span)];
      if (!replaces(before, holder) && !indexReplaces(s.target)) return;
      if (refused.some((earlier) => sameSpan(earlier, span))) return;
      if (span !== undefined) refused.push(span);
      const message = sentence(writtenPlaceText(sourceFile, span), holder.type);
      diagnostics.push(
        diagnosticAtSpan(sourceFile, span, sourceFile, message, TS_CODES.UNSUPPORTED),
      );
    });
  }
}
