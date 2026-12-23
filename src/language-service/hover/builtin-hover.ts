import type { Declaration, Identifier, Node, SourceFile } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ProgramView } from '../session/program-view.js';
import { declarationsOf, isAmbientDeclaration } from './ambient-declarations.js';
import { builtinMemberBoundTo } from './bound-member.js';
import { builtinSymbolOf } from './builtin-target.js';
import { lineAway, resolvedDeclaration, selectAtCall } from './call-line.js';
import { formLine } from './forms.js';
import { docsOfForm } from './form-docs.js';
import type { HoverName } from './name-model.js';
import { documentationOfDeclaration, tagsOfDeclaration } from './tags-of.js';
import { callOf } from './call-types.js';

export interface BuiltinContext {
  readonly view: ProgramView;
  readonly sourceFile: SourceFile;
}

interface At {
  readonly node: Node;
  readonly analysis: CompileTsSourceResult;
}

let cachedLibrary: string | undefined;
const awayNames = new Map<number, HoverName | null>();

export function builtinName(
  context: BuiltinContext,
  symbol: Symbol,
  at?: At,
  declarations: readonly Declaration[] = declarationsOf(context.view, symbol),
): HoverName | undefined {
  if (declarations.length === 0 || !declarations.every(isAmbientDeclaration)) return undefined;
  if (at !== undefined && callOf(at.node) !== undefined) {
    return builtinNameAt(context, symbol, declarations, at);
  }
  const declaration = declarations[0]!;
  const library = declaration.getSourceFile().text;
  if (library !== cachedLibrary) {
    awayNames.clear();
    cachedLibrary = library;
  }
  const known = awayNames.get(declaration.pos);
  if (known !== undefined) return known ?? undefined;
  const name = builtinNameAt(context, symbol, declarations, at);
  awayNames.set(declaration.pos, name ?? null);
  return name;
}

function builtinNameAt(
  context: BuiltinContext,
  symbol: Symbol,
  declarations: readonly Declaration[],
  at?: At,
): HoverName | undefined {
  const { view, sourceFile } = context;
  const builtin = builtinSymbolOf(view, symbol, declarations);
  if (builtin === undefined) return undefined;
  if (builtin.kind === 'constant') {
    return {
      signature: builtin.line,
      facts: [],
      documentation: documentationOfDeclaration(builtin.declaration),
      tags: tagsOfDeclaration(builtin.declaration),
    };
  }
  const { target } = builtin;
  const call = at === undefined ? undefined : callOf(at.node);
  const selected =
    call === undefined || at === undefined
      ? undefined
      : selectAtCall({ view, sourceFile, analysis: at.analysis }, target, call);
  const signature =
    selected === undefined ? lineAway(target) : formLine(selected.form, target.prefix);
  const form = selected?.form ?? target.forms[0];
  if (signature === undefined || form === undefined) return undefined;
  const resolved =
    selected?.declaration ??
    (call === undefined ? undefined : resolvedDeclaration(view, call)?.declaration);
  const docs = docsOfForm(target, form, resolved);
  return { signature, facts: [], ...docs };
}

export function builtinNameAtNode(
  view: ProgramView,
  sourceFile: SourceFile,
  analysis: CompileTsSourceResult,
  node: Identifier,
  known: { readonly symbol: Symbol | undefined; readonly declarations: readonly Declaration[] },
): HoverName | undefined {
  const { symbol, declarations } = known;
  if (symbol === undefined) return undefined;
  const named = builtinMemberBoundTo(view, declarations) ?? { symbol, declarations };
  return builtinName({ view, sourceFile }, named.symbol, { node, analysis }, named.declarations);
}
