import type { CallExpression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isDecorator,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { LanguageService, Symbol } from 'typescript/sync';
import { STAGE_CALLEES } from '../compiler/ts/stage-call.js';
import type { TypeshadeSignatureHelp } from './types.js';

function callAround(
  languageService: LanguageService,
  uri: string,
  start: number,
): { call: CallExpression; symbol: Symbol | undefined; sourceFile: SourceFile } | undefined {
  const program = languageService.getProgram();
  const sourceFile = program?.getSourceFile(uri);
  if (program === undefined || sourceFile === undefined) return undefined;
  let call: CallExpression | undefined;
  const visit = (node: Node): void => {
    if (start < node.getFullStart() || start > node.getEnd()) return;
    if (isCallExpression(node) && node.arguments.pos <= start) call = node;
    node.forEachChild(visit);
  };
  visit(sourceFile);
  if (call === undefined) return undefined;
  let callee: Node = call.expression;
  if (isPropertyAccessExpression(callee)) callee = callee.name;
  return { call, symbol: program.getTypeChecker().getSymbolAtLocation(callee), sourceFile };
}

function isStageCall(languageService: LanguageService, uri: string, start: number): boolean {
  const found = callAround(languageService, uri, start);
  if (found === undefined) return false;
  const { call, symbol, sourceFile } = found;
  return (
    isIdentifier(call.expression) &&
    (STAGE_CALLEES as readonly string[]).includes(call.expression.text) &&
    !isDecorator(call.parent) &&
    !(symbol?.declarations ?? []).some((d) => d.getSourceFile() === sourceFile)
  );
}

export function getSignatureHelp(
  languageService: LanguageService,
  uri: string,
  offset: number,
): TypeshadeSignatureHelp | undefined {
  const items = languageService.getSignatureHelpItems(uri, offset, undefined);
  if (!items) return undefined;
  if (isStageCall(languageService, uri, items.applicableSpan.start)) return undefined;
  return {
    signatures: items.items.map((item) => {
      const labels = item.parameters.map((p) => ts.displayPartsToString(p.displayParts));
      return {
        label:
          ts.displayPartsToString(item.prefixDisplayParts) +
          labels.join(ts.displayPartsToString(item.separatorDisplayParts)) +
          ts.displayPartsToString(item.suffixDisplayParts),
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
