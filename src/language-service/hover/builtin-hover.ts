import ts from 'typescript';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { builtinSymbolOf, isAmbient } from './builtin-target.js';
import { lineAway, selectAtCall } from './call-line.js';
import { formLine } from './forms.js';
import { docsOfForm } from './form-docs.js';
import type { HoverName } from './name-model.js';
import { documentationOf, tagsOf } from './tags-of.js';
import { callOf } from './call-types.js';

export interface BuiltinContext {
  readonly checker: ts.TypeChecker;
  readonly sourceFile: ts.SourceFile;
}

let cachedLibrary: ts.SourceFile | undefined;
const awayNames = new Map<number, HoverName | null>();

export function builtinName(
  context: BuiltinContext,
  symbol: ts.Symbol,
  at?: { readonly node: ts.Node; readonly analysis: CompileTsSourceResult },
): HoverName | undefined {
  if (at !== undefined && callOf(at.node) !== undefined) return builtinNameAt(context, symbol, at);
  const declaration = symbol.declarations?.[0];
  if (declaration === undefined || !isAmbient(symbol)) return undefined;
  const library = declaration.getSourceFile();
  if (library !== cachedLibrary) {
    if (library.text !== cachedLibrary?.text) awayNames.clear();
    cachedLibrary = library;
  }
  const known = awayNames.get(declaration.pos);
  if (known !== undefined) return known ?? undefined;
  const name = builtinNameAt(context, symbol, at);
  awayNames.set(declaration.pos, name ?? null);
  return name;
}

function builtinNameAt(
  context: BuiltinContext,
  symbol: ts.Symbol,
  at?: { readonly node: ts.Node; readonly analysis: CompileTsSourceResult },
): HoverName | undefined {
  const { checker, sourceFile } = context;
  const builtin = builtinSymbolOf(checker, sourceFile, symbol);
  if (builtin === undefined) return undefined;
  if (builtin.kind === 'constant') {
    return {
      signature: builtin.line,
      facts: [],
      documentation: documentationOf(symbol.getDocumentationComment(checker)),
      tags: tagsOf(symbol.getJsDocTags(checker)),
    };
  }
  const { target } = builtin;
  const call = at === undefined ? undefined : callOf(at.node);
  const selected =
    call === undefined || at === undefined
      ? undefined
      : selectAtCall({ checker, sourceFile, analysis: at.analysis }, target, call);
  const signature =
    selected === undefined ? lineAway(target) : formLine(selected.form, target.prefix);
  const form = selected?.form ?? target.forms[0];
  if (signature === undefined || form === undefined) return undefined;
  const docs = docsOfForm(
    checker,
    sourceFile,
    target,
    form,
    call === undefined ? undefined : checker.getResolvedSignature(call),
  );
  return { signature, facts: [], ...docs };
}

function methodBoundTo(checker: ts.TypeChecker, symbol: ts.Symbol): ts.Symbol | undefined {
  const declaration = symbol.valueDeclaration;
  if (declaration === undefined || !ts.isBindingElement(declaration)) return undefined;
  const name = declaration.propertyName ?? declaration.name;
  if (!ts.isIdentifier(name)) return undefined;
  const member = checker.getTypeAtLocation(declaration.parent).getProperty(name.text);
  return member !== undefined && (member.flags & ts.SymbolFlags.Method) !== 0 ? member : undefined;
}

export function builtinNameAtNode(
  languageService: ts.LanguageService,
  sourceFile: ts.SourceFile,
  analysis: CompileTsSourceResult,
  node: ts.Identifier,
): HoverName | undefined {
  const checker = languageService.getProgram()?.getTypeChecker();
  const symbol = checker?.getSymbolAtLocation(node);
  return checker === undefined || symbol === undefined
    ? undefined
    : builtinName({ checker, sourceFile }, methodBoundTo(checker, symbol) ?? symbol, {
        node,
        analysis,
      });
}
