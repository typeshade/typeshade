// Implements: Rule 6.6, Rule 7.10 (docs/language-design.md; traced in reqs/).

import { moduleVarSourceName } from '../../compiler/ts/module-var-names.js';
import type { Identifier, Node } from 'typescript/ast';
import { getTouchingPropertyName } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { linkedCompileOf } from '../../compiler/ts/source-file.js';
import { abstractConstTableOf, hasResultCopies } from '../../compiler/ts/symbols.js';
import { definitionPlacesOf } from '../definition/definition-places.js';
import { rangeForSpan, touchingNodeAtPosition } from '../positions.js';
import { quickInfoOf, quickSymbolAt } from '../quick-info/quick-info.js';
import type { DocumentAnalysis } from '../service/types.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeHover } from '../types.js';
import { abstractConstLine } from './abstract-const-line.js';
import { bindingLine, resourceBindingLine } from './binding-line.js';
import { isReferenceParam, referenceLine, declarationLine } from './declaration-line.js';
import { builtinNameAtNode } from './builtin-hover.js';
import { callOf } from './call-types.js';
import {
  genericCallAt,
  genericSignature,
  type GenericCall,
  type GenericCallContext,
} from './generic-call.js';
import { namesLibraryType } from './library-type.js';
import { earlyHoverName } from './early-name.js';
import { entryLocationLines } from './entry-location-lines.js';
import { isFlattenedConstant, writtenNameLine } from './flattened-constant.js';
import { importedSymbolOf } from './imported-symbol.js';
import { hostSuppliedLines } from './host-line.js';
import type { HoverName } from './name-model.js';
import { renderHoverName } from './render-name.js';
import { structNamesOf, writtenParams } from './program-index.js';
import { importedCallLine, resultCopiesLine } from './result-copies-line.js';
import { spellShaderType } from './spell-type.js';
import { declaredSymbolAt, implementationsOf, type ImportedSymbol } from './symbol-lookup.js';
import type { HoverProgram, HoverPrograms } from './types.js';

export function getHover(
  view: ProgramView,
  uri: string,
  offset: number,
  { result: analysis, tree, fileName }: DocumentAnalysis,
  programs: HoverPrograms,
): TypeshadeHover | undefined {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined) return undefined;
  const node = touchingNodeAtPosition(sourceFile, offset);
  const early = earlyHoverName(sourceFile, node, offset, (name) =>
    namesLibraryType(view, sourceFile, name),
  );
  if (early !== undefined) {
    return {
      contents: renderHoverName(early.name),
      range: rangeForSpan(sourceFile.text, early.span),
    };
  }

  const found = quickSymbolAt(view, sourceFile, offset);
  if (found === undefined) return undefined;
  const builtin = isIdentifier(node)
    ? builtinNameAtNode(view, sourceFile, analysis, node, found)
    : undefined;
  if (builtin !== undefined) {
    return {
      contents: renderHoverName(builtin),
      range: rangeForSpan(sourceFile.text, found.span),
    };
  }
  const generic = genericCallOf(node, {
    view,
    sourceFile,
    analysis,
    uri: fileName,
    tree,
  });
  const quickInfo = quickInfoOf(
    view,
    found,
    generic && {
      name: generic.member,
      text: (_call, arrow) => genericSignature(generic, arrow),
    },
  );
  if (quickInfo === undefined) return undefined;
  const named =
    isIdentifier(node) &&
    (analysis.symbols.some((s) => s.name === node.text) ||
      analysis.bindings.some((b) => b.name === node.text));
  const property = isIdentifier(node) && quickInfo.property;
  const linked = isIdentifier(node) && linkedCompileOf(analysis) !== undefined;
  const abstract =
    isIdentifier(node) &&
    ((abstractConstTableOf(tree)?.decls.length ?? 0) > 0 || hasResultCopies(tree));
  const defs = implementationsOf(
    named || property || linked || abstract
      ? definitionPlacesOf(view, getTouchingPropertyName(sourceFile, offset), quickInfo.located)
      : [],
    (fileName) => view.sourceFile(fileName),
  );
  const self: HoverProgram = { uri: fileName, analysis, tree };
  const own = named ? declaredSymbolAt(analysis, fileName, defs, property) : undefined;
  const imported: ImportedSymbol | undefined =
    own !== undefined || !isIdentifier(node)
      ? undefined
      : importedSymbolOf({ view, uri: fileName, sourceFile, self, defs, property, programs });
  const declared = own?.symbol;
  const read = own ?? imported;
  const shown =
    declared ??
    (imported === undefined ? undefined : { ...imported.symbol, name: (node as Identifier).text });
  const moduleVar =
    declared !== undefined
      ? analysis.vars.some((v) => moduleVarSourceName(v) === declared.name)
      : imported?.moduleVar === true;
  const isReference = declared?.kind === 'param' && isReferenceParam(sourceFile, declared);
  const program = imported?.program ?? self;
  const struct = structNamesOf(program, sourceFile, view);
  const line = (): string | undefined => {
    if (shown === undefined || read === undefined) return undefined;
    const at = imported ?? { sourceFile, start: shown.start };
    if (isFlattenedConstant(shown.kind, at.sourceFile, at.start))
      return writtenNameLine(quickInfo, spellShaderType(shown.type, struct));
    if (isReference) return `(parameter) ${shown.name}: ${spellShaderType(shown.type, struct)}`;
    const owner = read.oneOwner ? undefined : quickInfo.owner;
    if (!read.oneOwner && owner === undefined) return undefined;
    const params =
      shown.kind !== 'function'
        ? []
        : imported !== undefined
          ? writtenParams(imported.sourceFile, imported.start, program, shown, struct)
          : writtenParams(sourceFile, shown.start, program, shown, struct);
    return declarationLine(shown, moduleVar, struct, params, owner);
  };
  const display =
    abstractConstLine(
      node,
      defs,
      fileName,
      sourceFile,
      tree,
      view.checker,
      imported !== undefined && imported.program !== self ? imported.program.tree : undefined,
    ) ??
    resultCopiesLine(node, defs, fileName, sourceFile, analysis, tree, struct) ??
    (generic?.refused !== true
      ? (importedCallLine(
          node,
          imported?.symbol.kind === 'function' ? line() : undefined,
          quickInfo.display,
          defs,
          fileName,
          tree,
          sourceFile,
          struct,
        ) ?? line())
      : undefined) ??
    quickInfo.display;
  const resource =
    imported?.binding !== undefined
      ? bindingLine(imported.binding)
      : resourceBindingLine(analysis, sourceFile, fileName, defs, node);
  const fieldDefs = property || declared !== undefined ? defs : [];
  const name: HoverName = {
    signature: display,
    facts: [
      ...(isReference ? [referenceLine(declared!)] : []),
      ...(resource === undefined ? [] : [resource]),
      ...hostSuppliedLines(view, found),
      ...entryLocationLines(analysis, sourceFile, fileName, fieldDefs, declared, programs),
    ],
    documentation: quickInfo.documentation,
    tags: quickInfo.tags,
  };
  return {
    contents: renderHoverName(name),
    range: rangeForSpan(sourceFile.text, quickInfo.span),
  };
}

function genericCallOf(node: Node, context: GenericCallContext): GenericCall | undefined {
  const call = isIdentifier(node) ? callOf(node) : undefined;
  return call === undefined ? undefined : genericCallAt(context, call);
}
