import type { Declaration, Identifier, Node, SourceFile } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ProgramView } from '../session/program-view.js';
import { declarationsOf, isAmbientDeclaration } from './ambient-declarations.js';
import { builtinSymbolOf } from './builtin-target.js';
import { lineAway, selectAtCall } from './call-line.js';
import { formLine } from './forms.js';
import { docsOfForm } from './form-docs.js';
import type { HoverName } from './name-model.js';
import { documentationText, tagsOfInfos } from './tags-of.js';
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
  const builtin = builtinSymbolOf(view, sourceFile, symbol, declarations);
  if (builtin === undefined) return undefined;
  if (builtin.kind === 'constant') {
    return {
      signature: builtin.line,
      facts: [],
      documentation: documentationText(view.checker.getDocumentationCommentOfSymbol(symbol)),
      tags: tagsOfInfos(view.checker.getJsDocTagsOfSymbol(symbol)),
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
  const docs = docsOfForm(
    view,
    sourceFile,
    target,
    form,
    call === undefined ? undefined : view.checker.getResolvedSignature(call),
  );
  return { signature, facts: [], ...docs };
}

export function builtinNameAtNode(
  view: ProgramView,
  sourceFile: SourceFile,
  analysis: CompileTsSourceResult,
  node: Identifier,
  known: { readonly symbol: Symbol | undefined; readonly declarations: readonly Declaration[] },
): HoverName | undefined {
  return known.symbol === undefined
    ? undefined
    : builtinName({ view, sourceFile }, known.symbol, { node, analysis }, known.declarations);
}
