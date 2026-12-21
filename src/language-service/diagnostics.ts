// Implements: Rule 7.10, Rule 8.25, Rule 12.4, Rule 12.7 (docs/language-design.md; traced in reqs/).

import { analyzedTreeOf } from '../compiler/ts/source-file/analyzed-tree.js';
import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import type { Checker, Diagnostic, LanguageService } from 'typescript/sync';
import type { CompileTsSourceResult, TsCompilerDiagnostic } from '../compiler/ts/source-file.js';
import { TS_CODES } from '../compiler/ts/codes.js';
import { relatedSitesOf } from '../compiler/ts/diagnostic.js';
import { refusedVars, refusedWhole } from '../compiler/ts/semantic.js';
import { clampSpan, nodeAtPosition, rangeForSpan, spanForDiagnostic } from './positions.js';
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from './types.js';
export {
  isGpuBrandedType,
  isGpuExpression,
  isGpuLeftOperand,
  isGpuRightOperand,
  isGpuBinaryOperand,
  isGpuMaskOperation,
} from './diagnostics/gpu-brand.js';
import { foreignNameInRefusal } from './diagnostics/foreign-name.js';
import { spanOfNode } from './diagnostics/spans.js';
import { repeatsReadonlyWrite } from './diagnostics/readonly-write.js';
import { repeatsRefusedListUses } from './diagnostics/refused-list.js';
import { severityOfTs, severityOfTypeshade } from './diagnostics/severity.js';
import type { DiagnosticFilterContext } from './diagnostics/types.js';
import { ruleCodeOf } from './diagnostics/rule-code.js';
import { isFiltered } from './diagnostics/ts-filters.js';
import { isKnockOn } from './diagnostics/failed-calls.js';
import { sameMistakeSpans } from './diagnostics/same-mistake-spans.js';
import { SAME_MISTAKE } from './diagnostics/same-mistake.js';
import {
  isAboutRefusedStageCall,
  isInRefusedDecorator,
  isRemovedQualifierTypeName,
  isAboutRefusedIoArgument,
  refusedBuiltinDeclarations,
  isAboutRefusedBuiltinValue,
} from './diagnostics/refused-attributes.js';
import {
  namespaceStatementsRefused,
  repeatsRefusal,
  isResultOfRefusedCycle,
  repeatsStrictModeRefusal,
  readsDeclarationAsValue,
  isAboutRefusedOperation,
  type Refusals,
} from './diagnostics/refused-uses.js';
export {
  STRICT_MODE_CODES,
  CALL_CODES,
  MEMBER_CODES,
  DUPLICATE_CODES,
  UNIMPLEMENTED_CODES,
  UNTYPED_CODES,
} from './diagnostics/code-sets.js';
export {
  isAttributeOnTopLevelFunction,
  isDecoratorOnTopLevelFunctionParameter,
  isQualifierOnModuleFunction,
  isArraySizeValueTypeArgument,
  isFieldLiteralOfClass,
  isRemovedCallCallbackParameter,
  isPhonyAssignmentTarget,
  isLostBrandMember,
  isNullableImplicitReturn,
} from './diagnostics/filter-predicates.js';

export function mergeDiagnostics(
  sourceFile: SourceFile,
  typescript: readonly TypeshadeDiagnostic[],
  typeshade: readonly TypeshadeDiagnostic[],
  analysis: CompileTsSourceResult | undefined,
  checker: Checker | undefined,
): TypeshadeDiagnostic[] {
  if (analysis === undefined || analyzedTreeOf(analysis).text !== sourceFile.text) {
    return [...typescript, ...typeshade];
  }
  const context: DiagnosticFilterContext = { sourceFile, checker };
  const compilerErrors = typeshade.filter((d) => d.severity === 'error');
  const operatorRefusals = compilerErrors.filter((d) => d.code === TS_CODES.TYPE_MISMATCH);
  const refusals: Refusals = {
    whole: [
      ...refusedWhole(analyzedTreeOf(analysis)).map((n) => spanOfNode(n, analyzedTreeOf(analysis))),
      ...namespaceStatementsRefused(analyzedTreeOf(analysis), compilerErrors),
    ],
    vars: refusedVars(analyzedTreeOf(analysis)).map((n) => spanOfNode(n, analyzedTreeOf(analysis))),
  };
  const refusedBuiltins = refusedBuiltinDeclarations(sourceFile, compilerErrors);
  const importedBuiltinRefusals = analysis.diagnostics.filter(
    (d) =>
      d.category === 'error' &&
      d.fileName !== sourceFile.fileName &&
      (d.code === TS_CODES.TYPE_MISMATCH || d.code === TS_CODES.BUILTIN_NAME),
  );
  const keptTypescript = typescript.filter((diagnostic) => {
    if (diagnostic.severity !== 'error') return true;
    if (isKnockOn(context, diagnostic, typescript)) return false;
    if (isAboutRefusedOperation(context, diagnostic, operatorRefusals)) return false;
    if (isInRefusedDecorator(context, diagnostic, compilerErrors)) return false;
    if (isAboutRefusedStageCall(context, diagnostic, compilerErrors)) return false;
    if (isAboutRefusedIoArgument(context, diagnostic, compilerErrors)) return false;
    if (isRemovedQualifierTypeName(context, diagnostic, compilerErrors)) return false;
    if (isAboutRefusedBuiltinValue(context, diagnostic, refusedBuiltins, importedBuiltinRefusals))
      return false;
    if (repeatsRefusal(context, diagnostic, refusals, compilerErrors)) return false;
    if (repeatsStrictModeRefusal(context, diagnostic, compilerErrors)) return false;
    if (repeatsReadonlyWrite(context, diagnostic, compilerErrors)) return false;
    if (repeatsRefusedListUses(context, diagnostic, compilerErrors)) return false;
    if (readsDeclarationAsValue(context, diagnostic, compilerErrors)) return false;
    if (
      isResultOfRefusedCycle(
        context,
        diagnostic,
        analysis.diagnostics.filter((d) => d.code === TS_CODES.RECURSION),
      )
    )
      return false;
    if (
      ruleCodeOf(diagnostic.code) === 2318 &&
      diagnostic.message.includes("'Promise'") &&
      compilerErrors.some((e) => e.code === 'TS8072' && insideDynamicImport(context, e.span))
    ) {
      return false;
    }
    const pair = SAME_MISTAKE.find((p) => p.typescript === ruleCodeOf(diagnostic.code));
    if (pair === undefined) return true;
    return !compilerErrors.some(
      (error) =>
        pair.typeshade.has(String(error.code)) && sameMistakeSpans(context, diagnostic, error),
    );
  });
  return [
    ...keptTypescript.map(
      (diagnostic) =>
        foreignNameInRefusal(analyzedTreeOf(analysis), diagnostic, compilerErrors) ?? diagnostic,
    ),
    ...typeshade,
  ];
}

function insideDynamicImport(context: DiagnosticFilterContext, span: TypeshadeTextSpan): boolean {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, span.start);
  while (node !== undefined) {
    if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword) {
      return true;
    }
    node = node.parent;
  }
  return false;
}

function toTypeshadeDiagnostic(
  uri: string,
  sourceFile: SourceFile,
  diagnostic: Diagnostic,
): TypeshadeDiagnostic {
  const span = clampSpan(sourceFile.text, diagnostic.start ?? 0, diagnostic.length ?? 0);
  return {
    uri,
    span,
    range: rangeForSpan(sourceFile.text, span),
    severity: severityOfTs(diagnostic.category),
    message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
    code: diagnostic.code,
    source: 'typescript',
  };
}

export function getTypeScriptDiagnostics(
  languageService: LanguageService,
  sourceFile: SourceFile,
  uri: string,
): TypeshadeDiagnostic[] {
  const raw = [
    ...languageService.getSyntacticDiagnostics(uri),
    ...languageService.getSemanticDiagnostics(uri),
  ];
  const context: DiagnosticFilterContext = {
    sourceFile,
    checker: languageService.getProgram()?.getTypeChecker(),
  };
  return raw
    .filter((d) => !isFiltered(context, d))
    .map((d) => toTypeshadeDiagnostic(uri, sourceFile, d));
}

export function fromCompilerDiagnostic(
  sourceFile: SourceFile,
  uri: string,
  diagnostic: TsCompilerDiagnostic,
): TypeshadeDiagnostic {
  const span = spanForDiagnostic(sourceFile.text, diagnostic);
  const related = relatedSitesOf(diagnostic).map((site) => ({
    location: {
      uri: site.fileName,
      range: {
        start: { line: site.line - 1, character: site.character - 1 },
        end: { line: site.endLine - 1, character: site.endCharacter - 1 },
      },
    },
    message: RELATED_SITE_MESSAGE,
  }));
  return {
    uri,
    span,
    range: rangeForSpan(sourceFile.text, span),
    severity: severityOfTypeshade(diagnostic.category),
    message: diagnostic.message,
    code: diagnostic.code ?? 'TS8099',
    source: 'typeshade',
    ...(related.length > 0 ? { relatedInformation: related } : {}),
  };
}

const RELATED_SITE_MESSAGE = 'The place this diagnostic is about.';

export function getTypeshadeDiagnostics(
  analysis: CompileTsSourceResult,
  sourceFile: SourceFile,
  uri: string,
): TypeshadeDiagnostic[] {
  return (
    analysis.diagnostics
      // TypeScript's parse errors reach the editor from `getTypeScriptDiagnostics`, with their
      // own `TS1005`-style codes. The compiler's `SYNTAX` copies of them exist so a `compile()`
      // caller sees them without `tsc`; here they would underline the same token twice.
      .filter((d) => d.code !== TS_CODES.SYNTAX)
      // A document's list is what is located in it (Rule 3.9): a mistake in a file it imports
      // is shown on that file, as `tsc` shows it, and its offsets index that file's text. A
      // refusal that only this program makes about an imported declaration is located here,
      // at the use: the compiler reports it in the entry file (`compileLinked`, #1186).
      .filter((d) => d.fileName === sourceFile.fileName)
      .map((d) => fromCompilerDiagnostic(sourceFile, uri, d))
  );
}
