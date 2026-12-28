// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type {
  Expr,
  FuncDecl,
  ModuleDecl,
  ShaderType,
  Stmt,
  StructDecl,
} from '../../../ir/index.js';
import { isF64, isMat64, isVec64, typeKey } from '../../../ir/types.js';
import { eachExpr } from '../../../ir/visit.js';
import { GLSL_RESERVED_PREFIXES, RESERVED_WORDS } from '../../../reserved-words.js';
import { fnWrites, type FnWrites } from '../../effects.js';
import { namesVisibleIn } from '../../fresh-names.js';
import { bodyHasRaw, collectMutatedRoots } from '../expr-utils.js';
import { mapExpr } from '../ir-transform.js';
import { eachBlockStmt, eachBodyExpr, rewriteBlocks } from './blocks.js';
import { takeName } from './take-name.js';

type Field = StructDecl['fields'][number];

interface Split {
  readonly fields: readonly Field[];
  readonly args: readonly Expr[];
}

type Structs = ReadonlyMap<string, StructDecl>;

function holdsDouble(t: ShaderType, structs: Structs): boolean {
  if (isF64(t) || isVec64(t) || isMat64(t)) return true;
  if (t.kind === 'array') return holdsDouble(t.elem, structs);
  if (t.kind !== 'struct') return false;
  return structs.get(t.name)?.fields.some((f) => holdsDouble(f.type, structs)) === true;
}

function splitOf(value: Expr | undefined, structs: Structs): Split | undefined {
  if (value?.op !== 'construct' || value.type.kind !== 'struct') return undefined;
  if (holdsDouble(value.type, structs)) return undefined;
  const fields = structs.get(value.type.name)?.fields;
  if (fields === undefined || fields.length === 0 || fields.length !== value.args.length)
    return undefined;
  if (fields.some((f, k) => typeKey(f.type) !== typeKey(value.args[k]!.type))) return undefined;
  return { fields, args: value.args };
}

function isConstant(e: Expr): boolean {
  let constant = true;
  eachExpr(e, (x) => {
    if (x.op === 'varref' || x.op === 'param' || x.op === 'call' || x.op === 'externref')
      constant = false;
  });
  return constant;
}

function candidates(f: FuncDecl, structs: Structs, writes: FnWrites): Map<string, Split> {
  const found = new Map<string, Split>();
  eachBlockStmt(f.body, (s) => {
    if (s.s !== 'var' && s.s !== 'let') return;
    if (s.s === 'var' && s.init !== undefined && !isConstant(s.init)) return;
    const split = splitOf(s.s === 'var' ? s.init : s.expr, structs);
    if (split !== undefined) found.set(s.name, split);
  });
  if (found.size === 0) return found;
  const mutated = new Set<string>();
  collectMutatedRoots(f.body, mutated, writes);
  for (const name of mutated) found.delete(name);
  onlyFieldRead(f.body, found);
  return found;
}

function onlyFieldRead(body: readonly Stmt[], found: Map<string, Split>): void {
  const refs = new Map<string, number>();
  const reads = new Map<string, number>();
  const count = (m: Map<string, number>, name: string): void => {
    m.set(name, (m.get(name) ?? 0) + 1);
  };
  eachBodyExpr(body, (e) => {
    if ((e.op === 'varref' || e.op === 'param') && found.has(e.name)) count(refs, e.name);
    if (e.op !== 'member' || e.base.op !== 'varref') return;
    const split = found.get(e.base.name);
    if (split?.fields.some((f) => f.name === e.field) === true) count(reads, e.base.name);
  });
  for (const name of [...found.keys()])
    if ((refs.get(name) ?? 0) !== (reads.get(name) ?? 0)) found.delete(name);
}

function partName(local: string, field: string, taken: Set<string>): string {
  let base = `${local}_${field}`.replace(/_{2,}/g, '_');
  if (GLSL_RESERVED_PREFIXES.some((p) => base.startsWith(p))) base = `_${base}`;
  if (/_\d*$/.test(base) || RESERVED_WORDS.has(base)) base = `${base}e`;
  return takeName(base, taken);
}

function splitFunction(m: ModuleDecl, f: FuncDecl, structs: Structs, writes: FnWrites): FuncDecl {
  const found = candidates(f, structs, writes);
  if (found.size === 0) return f;
  const taken = namesVisibleIn(m, f);
  const names = new Map<string, Map<string, string>>();
  for (const [local, split] of found) {
    const parts = split.fields.map((x) => [x.name, partName(local, x.name, taken)] as const);
    names.set(local, new Map(parts));
  }
  const read = (e: Expr): Expr => {
    if (e.op !== 'member' || e.base.op !== 'varref') return e;
    const name = names.get(e.base.name)?.get(e.field);
    return name === undefined ? e : { op: 'varref', type: e.type, name };
  };
  const declare = (s: Stmt): readonly Stmt[] | undefined => {
    if (s.s !== 'var' && s.s !== 'let') return undefined;
    const split = found.get(s.name);
    if (split === undefined) return undefined;
    const parts = names.get(s.name)!;
    return split.fields.map((x, k): Stmt => ({
      s: 'let',
      name: parts.get(x.name)!,
      expr: mapExpr(split.args[k]!, read),
      span: s.span,
    }));
  };
  return { ...f, body: rewriteBlocks(f.body, declare, (e) => mapExpr(e, read)) };
}

export function splitLocalStructs(m: ModuleDecl): ModuleDecl {
  if (m.structs.length === 0) return m;
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const writes = fnWrites(m);
  const funcs = m.funcs.map((f) => (bodyHasRaw(f.body) ? f : splitFunction(m, f, structs, writes)));
  return funcs.every((f, i) => f === m.funcs[i]) ? m : { ...m, funcs };
}

export function readsStructConstruct(m: ModuleDecl, f: FuncDecl): boolean {
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  let direct = false;
  eachBodyExpr(f.body, (e) => {
    if (e.op === 'member' && splitOf(e.base, structs) !== undefined) direct = true;
  });
  return direct || candidates(f, structs, fnWrites(m)).size > 0;
}
