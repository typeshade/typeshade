// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../core/ir/nodes.js';
import { shownName } from '../../../core/ir/marked-names.js';
import { scopedNamesOf } from '../../../core/ir/scoped-names.js';
import { sourceSpanOf, type SourceSpan } from '../../../core/ir/span.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { holdsHandle, isHandle, structsWithHandles } from '../../../core/passes/caller-memory.js';
import { namesIn } from '../function-values/cells/index-names.js';
import { chosenHandlesFrom } from './chosen-handles/chosen.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';

interface Refusal {
  readonly why: 'chosen' | 'hidden' | 'returned' | 'unknown' | 'held';
  readonly sentence: string;
  readonly at: SourceSpan | undefined;
  readonly isSettled?: boolean;
}

const BY_CAUSE: readonly Refusal['why'][] = ['chosen', 'hidden', 'returned', 'held', 'unknown'];

const handleWord = (t: ShaderType): string =>
  t.kind.startsWith('sampler') ? 'sampler' : 'texture';

const readWhereUsed = (what: string): string =>
  `: a ${what} is a resource handle, which is not a value, and no variable can hold one. ` +
  `Read each ${what} where it is used, and select between the results.`;

const passAlone = (what: string): string =>
  `: a ${what} is a resource handle, which is not a value, and no object or list can hold one. ` +
  `Pass each ${what} as a parameter of its own.`;

const returnNothing = (what: string): string =>
  `: a ${what} is a resource handle, which is not a value, and only a function that does nothing ` +
  `else can return one. Return nothing, and name the ${what} where it is used.`;

const writtenAs = (f: FuncDecl, name: string): string | undefined =>
  scopedNamesOf(f)?.find((n) => n.ir === name)?.source;

function heldWord(t: ShaderType, m: ModuleDecl): string {
  const holders = structsWithHandles(m.structs);
  const fields = new Map(m.structs.map((s) => [s.name, s.fields]));
  const handleIn = (x: ShaderType): ShaderType | undefined => {
    if (isHandle(x)) return x;
    if (x.kind === 'array') return handleIn(x.elem);
    if (x.kind !== 'struct' || !holders.has(x.name)) return undefined;
    return fields
      .get(x.name)!
      .map((f) => handleIn(f.type))
      .find((h) => h !== undefined);
  };
  return handleWord(handleIn(t)!);
}

function declaredTypes(f: FuncDecl | undefined): ReadonlyMap<string, ShaderType> {
  const types = new Map<string, ShaderType>();
  const visit = (s: Stmt): void => {
    if (s.s === 'let') types.set(s.name, s.expr.type);
    if (s.s === 'var') types.set(s.name, s.type);
    eachStmtExpr(s, () => {}, visit);
  };
  f?.body.forEach(visit);
  return types;
}

function heldIn(f: FuncDecl, m: ModuleDecl, split: ModuleDecl): Refusal[] {
  const holders = structsWithHandles(m.structs);
  const holds = (t: ShaderType): boolean => holdsHandle(t, holders);
  const left = declaredTypes(split.funcs.find((g) => g.name === f.name));
  const out: Refusal[] = [];
  const add = (type: ShaderType, local: string | undefined, at: SourceSpan | undefined): void => {
    if (!holds(type)) return;
    const stays = local === undefined ? undefined : left.get(local);
    const isSettled = stays === undefined || !holds(stays);
    const name = local && writtenAs(f, local);
    const what = heldWord(type, m);
    if (isHandle(type) && name !== undefined) {
      const sentence = `"${name}" names one ${what} or another${readWhereUsed(what)}`;
      out.push({ why: 'unknown', at, sentence, isSettled });
    } else if (!isHandle(type)) {
      const holder = name === undefined ? 'An object or a list here' : `"${name}"`;
      const sentence = `${holder} holds a ${what}${passAlone(what)}`;
      out.push({ why: 'held', at, sentence, isSettled });
    }
  };
  if (isHandle(f.ret)) {
    const what = handleWord(f.ret);
    const sentence = `"${shownName(f.name)}" returns a ${what}${returnNothing(what)}`;
    return [{ why: 'returned', at: f.nameSpan ?? sourceSpanOf(f), sentence }];
  }
  if (holds(f.ret)) return [];
  const visit = (s: Stmt): void => {
    if (s.s === 'let') add(s.expr.type, s.name, sourceSpanOf(s));
    if (s.s === 'var') add(s.type, s.name, sourceSpanOf(s));
    const made = (x: Expr): void => {
      if (x.op === 'construct' || x.op === 'call') add(x.type, undefined, sourceSpanOf(s));
    };
    eachStmtExpr(s, (e) => eachExpr(e, made), visit);
  };
  f.body.forEach(visit);
  return [out.find((r) => r.isSettled === false) ?? out[0]].filter((r) => r !== undefined);
}

function hiddenBy(entry: FuncDecl, reached: readonly FuncDecl[], m: ModuleDecl): Refusal[] {
  const handles = new Map(m.bindings.filter((b) => isHandle(b.type)).map((b) => [b.name, b.type]));
  const holders = structsWithHandles(m.structs);
  const givers = reached.filter((f) => holdsHandle(f.ret, holders));
  return entry.params.flatMap((p) => {
    const type = handles.get(p.name);
    const giver = type && givers.find((f) => namesIn(f).has(p.name));
    if (giver === undefined) return [];
    const what = handleWord(type!);
    const sentence =
      `"${p.name}" is an input of "${shownName(entry.name)}", and it hides the ${what} "${p.name}" ` +
      `that "${shownName(giver.name)}" returns. Give the input another name.`;
    return [{ why: 'hidden', at: entry.nameSpan ?? sourceSpanOf(entry), sentence }];
  });
}

function chosenFrom(m: ModuleDecl, roots: readonly FuncDecl[]): Refusal[] {
  return chosenHandlesFrom(m, roots).map(({ in: f, name, type, span: at }) => {
    const what = handleWord(type);
    const chooser =
      name === undefined
        ? `"${shownName(f.name)}" returns one ${what} or another`
        : `"${writtenAs(f, name) ?? shownName(name)}" names one ${what} and then another`;
    return { why: 'chosen', at, sentence: chooser + readWhereUsed(what) };
  });
}

export interface HeldCode {
  readonly entries: readonly FuncDecl[];
  readonly reached: readonly FuncDecl[];
  readonly split: ModuleDecl;
}

export function refuseHeldHandles(
  sourceFile: SourceFile,
  m: ModuleDecl,
  { entries, reached, split }: HeldCode,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const all = [
    ...chosenFrom(m, entries),
    ...entries.flatMap((e) => hiddenBy(e, reached, m)),
    ...reached.flatMap((f) => heldIn(f, m, split)),
  ];
  const cause = BY_CAUSE.find((why) => all.some((r) => r.why === why));
  const found = all.filter((r) => r.why === cause);
  const notSettled = found.filter((r) => r.isSettled === false);
  for (const { sentence, at } of notSettled.length > 0 ? notSettled : found)
    diagnostics.push(diagnosticAtSpan(sourceFile, at, undefined, sentence, TS_CODES.UNSUPPORTED));
}
