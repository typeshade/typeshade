import { authoredOf } from '../core/host-spelling.js';
import { externFnsOf, hostSymbolsUsed, isExternFn } from '../core/ir/host-functions.js';
import type { CpuValue } from '../core/cpu-runtime.js';
import type { Expr, ModuleDecl, Stmt, StructDecl } from '../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../core/ir/visit.js';
import type { ShaderType } from '../core/ir/types.js';
import { typeKey } from '../core/ir/types.js';
import { compileTsSource } from '../compiler/ts/source-file.js';
import { withCopiedObjects } from '../core/copied-objects.js';

/** The watch text did not compile, or referred to something the snippet could not be given.
 *
 *  Exported from `typeshade/debug`.
 */
export class DebugWatchError extends Error {
  /** One sentence per problem, as the front end worded it. The front end's own diagnostics,
   *  unedited: a watch's type error should read exactly as it reads in the editor. */
  readonly problems: readonly string[];
  constructor(expression: string, problems: readonly string[]) {
    super(`typeshade/debug: cannot evaluate watch "${expression}": ${problems.join('; ')}`);
    this.name = 'DebugWatchError';
    this.problems = problems;
  }
}

/** A compiled watch: the lowered expression and the type the compiler gave it.
 *
 *  Exported from `typeshade/debug`.
 */
export interface CompiledWatch {
  /** The lowered expression, over the scope's names. Its `call` nodes name their callee, so
   *  the interpreter resolves them against the running module rather than the snippet's
   *  stubs. */
  readonly expr: Expr;
  /** What the compiler decided the expression's type is, which is what a watch box needs in
   *  order to render the value as `vec3f(…)` rather than as three loose numbers. */
  readonly type: ShaderType;
  /** The scope names the expression actually reads, so a caller can bind only those. */
  readonly reads: readonly string[];
}

function sourceTypeName(t: ShaderType): string | undefined {
  switch (t.kind) {
    case 'scalar':
      return t.scalar;
    case 'f64':
      return 'f64';
    case 'vec':
      return `vec${t.n}${t.elem[0]}`;
    case 'vec64':
      return `vec${t.n}f64`;
    case 'mat':
      if (t.elem === 'f32') return `mat${t.cols}x${t.rows}`;
      return t.cols === t.rows ? `mat${t.cols}<f64>` : undefined;
    case 'struct':
      return t.name;
    case 'array': {
      if (t.size === undefined) return undefined;
      const elem = sourceTypeName(t.elem);
      return elem === undefined ? undefined : `array<${elem}, ${t.size}>`;
    }
    default:
      return undefined;
  }
}

function zeroLiteral(t: ShaderType): string | undefined {
  switch (t.kind) {
    case 'scalar':
      return t.scalar === 'bool' ? 'false' : t.scalar === 'f32' ? '0.' : '0';
    case 'f64':
      return '0.';
    case 'vec':
    case 'vec64': {
      const zero = t.kind === 'vec64' || t.elem === 'f32' ? '0.' : '0';
      return `${sourceTypeName(t)!}(${Array(t.n).fill(zero).join(', ')})`;
    }
    default:
      return undefined;
  }
}

function structsIn(t: ShaderType, into: Set<string>): void {
  if (t.kind === 'struct') into.add(t.name);
  else if (t.kind === 'array') structsIn(t.elem, into);
}

function declareStructs(structs: readonly StructDecl[], needed: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const s of structs) {
    if (!needed.has(s.name)) continue;
    const fields: string[] = [];
    for (const f of s.fields) {
      const spelling = sourceTypeName(f.type);
      if (spelling !== undefined) fields.push(`  ${f.name}: ${spelling}`);
    }
    out.push(`class ${s.name} {\n${fields.join('\n')}\n}`);
  }
  return out;
}

function declareHelpers(m: ModuleDecl, structs: Set<string>): string[] {
  const out: string[] = [];
  for (const f of m.funcs) {
    if (f.stage !== undefined) continue;
    if (f.ret === undefined) continue;
    const ret = sourceTypeName(f.ret);
    const zero = zeroLiteral(f.ret);
    if (ret === undefined || zero === undefined) continue;
    const params: string[] = [];
    let spellable = true;
    for (const p of f.params) {
      const spelling = sourceTypeName(p.type);
      if (spelling === undefined) spellable = false;
      else {
        params.push(`${p.name}: ${spelling}`);
        structsIn(p.type, structs);
      }
    }
    if (!spellable) continue;
    structsIn(f.ret, structs);
    out.push(`function ${f.name}(${params.join(', ')}): ${ret} { return ${zero} }`);
  }
  return out;
}

function declareHosts(m: ModuleDecl, expression: string, taken: ReadonlySet<string>): string[] {
  const mentioned = new Set(expression.split(/[^\p{L}\p{M}\p{N}_$]+/u));
  const out: string[] = [];
  for (const x of m.externs ?? []) {
    const name = authoredOf(x.name);
    if (taken.has(name) || !mentioned.has(name)) continue;
    if (!isExternFn(x)) {
      out.push(`declare const ${name}: extern<${sourceTypeName(x.type)}>;`);
      continue;
    }
    const params = x.params.map((p) => `${p.name}: ${sourceTypeName(p.type)}`);
    const ret = x.ret.kind === 'void' ? 'void' : sourceTypeName(x.ret);
    out.push(`declare function ${name}(${params.join(', ')}): ${ret};`);
  }
  return out;
}

function hostCalled(m: ModuleDecl, body: readonly Stmt[]): string | undefined {
  const functions = new Set(externFnsOf(m).map((f) => f.name));
  let found: string | undefined;
  const read = (e: Expr): void => {
    if (e.op !== 'call') return;
    const reached = e.host === true ? [e.fn] : hostSymbolsUsed(m, e.fn);
    const host = reached.find((n) => e.host === true || functions.has(n));
    if (host !== undefined) found ??= authoredOf(host);
  };
  const visit = (s: Stmt): void => eachStmtExpr(s, (e) => eachExpr(e, read), visit);
  body.forEach(visit);
  return found;
}

const FN = '__typeshade_watch__';
const VALUE = '__typeshade_watch_value__';

/** Compile one watch expression against the names a paused frame can see.
 *
 *  `scope` is every name the expression may use and the type the session recorded for it: a
 *  frame's parameters and locals, and the module's bindings. A name whose type has no
 *  source-language spelling is skipped; see the module header.
 *
 *  Exported from `typeshade/debug`.
 *
 *  @param m - the module being debugged, for its structs and helpers.
 *  @param scope - name to declared type, for everything in scope at the pause.
 *  @param expression - the watch text, exactly as the user typed it.
 *  @returns the lowered expression, its type, and the names it reads.
 *  @throws {@link DebugWatchError} when the text does not compile in that scope.
 *
 *  @example
 *  ```ts
 *  const w = compileWatch(module, frame.localTypes, 'length(p.xy) * 2.')
 *  console.log(w.type) // { kind: 'scalar', scalar: 'f32' }
 *  ```
 */
export function compileWatch(
  m: ModuleDecl,
  scope: ReadonlyMap<string, ShaderType>,
  expression: string,
): CompiledWatch {
  const trimmed = expression.trim();
  if (trimmed === '') throw new DebugWatchError(expression, ['the expression is empty']);

  const structs = new Set<string>();
  const params: string[] = [];
  const bound: string[] = [];
  for (const [name, type] of scope) {
    const spelling = sourceTypeName(type);
    if (spelling === undefined) continue;
    params.push(`${name}: ${spelling}`);
    bound.push(name);
    structsIn(type, structs);
  }
  const helpers = declareHelpers(m, structs);
  const taken = new Set([...scope.keys(), ...m.funcs.map((f) => f.name)]);

  const source = [
    '"use typeshade"',
    ...declareStructs(m.structs, structs),
    ...helpers,
    ...declareHosts(m, expression, taken),
    `export function ${FN}(${params.join(', ')}): void {`,
    `  const ${VALUE} = (${trimmed})`,
    '}',
  ].join('\n');

  const r = withCopiedObjects(() =>
    compileTsSource(source, {
      fileName: `watch:${trimmed}`,
      emit: false,
    }),
  );
  const errors = r.diagnostics.filter((d) => d.category === 'error').map((d) => d.message);
  if (errors.length > 0) throw new DebugWatchError(expression, errors);

  const fn = r.funcs.find((f) => f.name === FN);
  const called = fn === undefined ? undefined : hostCalled(m, fn.body);
  if (called !== undefined) {
    throw new DebugWatchError(expression, [
      `a watch that calls "${called}", which the host supplies, is not supported yet: watch a local that holds its result`,
    ]);
  }
  const stmt = fn?.body[0];
  if (!fn || stmt?.s !== 'let' || stmt.name !== VALUE) {
    throw new DebugWatchError(expression, ['the compiler did not lower the watch to a value']);
  }
  const reads = new Set<string>();
  collectReads(stmt.expr, reads);
  return { expr: stmt.expr, type: stmt.expr.type, reads: bound.filter((n) => reads.has(n)) };
}

function collectReads(e: Expr, into: Set<string>): void {
  eachExpr(e, (x) => {
    if (x.op === 'varref' || x.op === 'param') into.add(x.name);
  });
}

/** A watch's answer.
 *
 *  Exported from `typeshade/debug`.
 */
export interface DebugWatchValue {
  /** The value, in the CPU value model: a number, a flat array, an object by field name. */
  readonly value: CpuValue;
  /** The type the compiler gave the expression, for rendering it. */
  readonly type: ShaderType;
  /** Whether the answer is a stand-in rather than a result: the expression read a name the
   *  frame had marked, or called a helper that reached a GPU stub. The same meaning as
   *  `DebugStackFrame.stubbedLocals`, applied to a value that has no name, and the only thing
   *  distinguishing `d * 1000.` from `clean * 1000.` when a stub made both of them zero. */
  readonly stubbed: boolean;
}

export function watchCacheKey(scope: ReadonlyMap<string, ShaderType>, expression: string): string {
  const shape = [...scope]
    .map(([n, t]) => `${n}:${typeKey(t)}`)
    .sort()
    .join(',');
  return `${shape} ${expression.trim()}`;
}
