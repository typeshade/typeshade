import ts from 'typescript';
import { STAGE_CALLEES } from '../compiler/ts/stage-call.js';
import type { CompileTsSourceResult } from '../compiler/ts/source-file.js';
import { builtinSignatureHelp } from './signature/builtin-help.js';
import { readViewName } from './hover/read-view.js';
import type { TypeshadeSignatureHelp } from './types.js';

function callAround(
  languageService: ts.LanguageService,
  uri: string,
  start: number,
):
  | { call: ts.CallExpression; symbol: ts.Symbol | undefined; sourceFile: ts.SourceFile }
  | undefined {
  const program = languageService.getProgram();
  const sourceFile = program?.getSourceFile(uri);
  if (program === undefined || sourceFile === undefined) return undefined;
  let call: ts.CallExpression | undefined;
  const visit = (node: ts.Node): void => {
    if (start < node.getFullStart() || start > node.getEnd()) return;
    if (ts.isCallExpression(node) && node.arguments.pos <= start) call = node;
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  if (call === undefined) return undefined;
  let callee: ts.Node = call.expression;
  if (ts.isPropertyAccessExpression(callee)) callee = callee.name;
  return { call, symbol: program.getTypeChecker().getSymbolAtLocation(callee), sourceFile };
}

function isStageCall(languageService: ts.LanguageService, uri: string, start: number): boolean {
  const found = callAround(languageService, uri, start);
  if (found === undefined) return false;
  const { call, symbol, sourceFile } = found;
  return (
    ts.isIdentifier(call.expression) &&
    (STAGE_CALLEES as readonly string[]).includes(call.expression.text) &&
    !ts.isDecorator(call.parent) &&
    !(symbol?.declarations ?? []).some((d) => d.getSourceFile() === sourceFile)
  );
}

function typedAs(text: string, view: string | undefined): string {
  const at = text.indexOf(': ');
  return view === undefined || at < 0 ? text : `${text.slice(0, at + 2)}${view}`;
}

function viewsOfCall(checker: ts.TypeChecker, call: ts.CallExpression) {
  const resolved = checker.getResolvedSignature(call);
  if (resolved === undefined) return undefined;
  return {
    parameters: resolved.parameters.map((p) =>
      readViewName(checker, checker.getTypeOfSymbolAtLocation(p, call), call),
    ),
    result: readViewName(checker, resolved.getReturnType(), call),
  };
}

export function getSignatureHelp(
  languageService: ts.LanguageService,
  uri: string,
  offset: number,
  analysis: CompileTsSourceResult,
): TypeshadeSignatureHelp | undefined {
  const items = languageService.getSignatureHelpItems(uri, offset, undefined);
  if (!items) return undefined;
  if (isStageCall(languageService, uri, items.applicableSpan.start)) return undefined;
  const found = callAround(languageService, uri, items.applicableSpan.start);
  const checker = languageService.getProgram()?.getTypeChecker();
  if (found?.symbol !== undefined && checker !== undefined && !ts.isDecorator(found.call.parent)) {
    const builtin = builtinSignatureHelp(
      checker,
      found.sourceFile,
      analysis,
      { call: found.call, symbol: found.symbol },
      items,
    );
    if (builtin !== undefined) return builtin;
  }
  const views =
    found !== undefined && checker !== undefined ? viewsOfCall(checker, found.call) : undefined;
  return {
    signatures: items.items.map((item, index) => {
      const own = index === items.selectedItemIndex ? views : undefined;
      const labels = item.parameters.map((p, i) =>
        typedAs(ts.displayPartsToString(p.displayParts), own?.parameters[i]),
      );
      return {
        label:
          ts.displayPartsToString(item.prefixDisplayParts) +
          labels.join(ts.displayPartsToString(item.separatorDisplayParts)) +
          typedAs(ts.displayPartsToString(item.suffixDisplayParts), own?.result),
        documentation: ts.displayPartsToString(item.documentation) || undefined,
        parameters: item.parameters.map((p, i) => ({
          label: labels[i]!,
          documentation: ts.displayPartsToString(p.documentation) || undefined,
        })),
      };
    }),
    activeSignature: items.selectedItemIndex,
    activeParameter: items.argumentIndex,
  };
}
