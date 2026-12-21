import type { Identifier, Node, SourceFile } from 'typescript/ast';
import type { Symbol } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { ProgramView } from '../session/program-view.js';
import { ambientDeclarationsOf } from './ambient-declarations.js';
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
): HoverName | undefined {
  if (at !== undefined && callOf(at.node) !== undefined) return builtinNameAt(context, symbol, at);
  const declaration = ambientDeclarationsOf(context.view, symbol)?.[0];
  if (declaration === undefined) return undefined;
  const library = declaration.getSourceFile().text;
  if (library !== cachedLibrary) {
    awayNames.clear();
    cachedLibrary = library;
  }
  const known = awayNames.get(declaration.pos);
  if (known !== undefined) return known ?? undefined;
  const name = builtinNameAt(context, symbol, at);
  awayNames.set(declaration.pos, name ?? null);
  return name;
}

function builtinNameAt(context: BuiltinContext, symbol: Symbol, at?: At): HoverName | undefined {
  const { view, sourceFile } = context;
  const builtin = builtinSymbolOf(view, sourceFile, symbol);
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
): HoverName | undefined {
  const symbol = view.checker.getSymbolAtLocation(node);
  return symbol === undefined
    ? undefined
    : builtinName({ view, sourceFile }, symbol, { node, analysis });
}
