// Implements: Rule 7.10, Rule 8.25, Rule 12.4, Rule 12.7 (docs/language-design.md; traced in reqs/).

import type { DocumentAnalysis } from './service/types.js';
import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import type { Checker } from 'typescript/sync';
import type { CompileTsSourceResult, TsCompilerDiagnostic } from '../compiler/ts/source-file.js';
import { TS_CODES } from '../compiler/ts/codes.js';
import { relatedSitesOf } from '../compiler/ts/diagnostic.js';
import { refusedVars, refusedWhole } from '../compiler/ts/semantic.js';
import { nodeAtPosition, rangeForSpan, spanForDiagnostic } from './positions.js';
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from './types.js';
export {
  getTypeScriptDiagnostics,
  typeScriptDiagnosticsFrom,
} from './diagnostics/typescript-diagnostics.js';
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
import { repeatsPatternRefusal } from './diagnostics/pattern-repeats.js';
import { repeatsReadonlyWrite } from './diagnostics/readonly-write.js';
import { repeatsRefusedListUses } from './diagnostics/refused-list.js';
import { severityOfTypeshade } from './diagnostics/severity.js';
import type { DiagnosticFilterContext } from './diagnostics/types.js';
import { ruleCodeOf } from './diagnostics/rule-code.js';
import { isKnockOn } from './diagnostics/failed-calls.js';
import { isPlainFileListType } from './diagnostics/plain-list-type.js';
import { isPlainOptionalRead } from './diagnostics/plain-optional.js';
import { isPlainLiteralType } from './diagnostics/plain-literal-type.js';
import { repeatsPlainValueRefusal } from './diagnostics/plain-value-repeats.js';
import { sameMistakeSpans } from './diagnostics/same-mistake-spans.js';
import {
  redeclaredLibraryNames,
  repeatsLibraryRedeclaration,
} from './diagnostics/library-redeclaration.js';
import { repeatsHostRefusal } from './diagnostics/host-declaration-repeats.js';
import { repeatsTypeParameterArgument } from './diagnostics/type-parameter.js';
import { repeatsTypeParameterRefusal } from './diagnostics/type-parameter-arithmetic.js';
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
  analysis: DocumentAnalysis | undefined,
  checker: Checker | undefined,
): TypeshadeDiagnostic[] {
  if (analysis === undefined || analysis.tree.text !== sourceFile.text) {
    return [...typescript, ...typeshade];
  }
  const context: DiagnosticFilterContext = { sourceFile, checker };
  const compilerErrors = typeshade.filter((d) => d.severity === 'error');
  const operatorRefusals = compilerErrors.filter((d) => d.code === TS_CODES.TYPE_MISMATCH);
  const refusals: Refusals = {
    whole: [
      ...refusedWhole(analysis.tree).map((n) => spanOfNode(n, analysis.tree)),
      ...namespaceStatementsRefused(analysis.tree, compilerErrors),
    ],
    vars: refusedVars(analysis.tree).map((n) => spanOfNode(n, analysis.tree)),
  };
  const refusedBuiltins = refusedBuiltinDeclarations(sourceFile, compilerErrors);
  const redeclared = redeclaredLibraryNames(sourceFile, compilerErrors);
  const importedBuiltinRefusals = analysis.result.diagnostics.filter(
    (d) =>
      d.category === 'error' &&
      d.fileName !== analysis.fileName &&
      (d.code === TS_CODES.TYPE_MISMATCH || d.code === TS_CODES.BUILTIN_NAME),
  );
  const keptTypescript = typescript.filter((diagnostic) => {
    if (diagnostic.severity !== 'error') return true;
    if (isKnockOn(context, diagnostic, typescript)) return false;
    if (repeatsLibraryRedeclaration(context, diagnostic, redeclared)) return false;
    if (isAboutRefusedOperation(context, diagnostic, operatorRefusals)) return false;
    if (isInRefusedDecorator(context, diagnostic, compilerErrors)) return false;
    if (isAboutRefusedStageCall(context, diagnostic, compilerErrors)) return false;
    if (isAboutRefusedIoArgument(context, diagnostic, compilerErrors)) return false;
    if (isRemovedQualifierTypeName(context, diagnostic, compilerErrors)) return false;
    if (isAboutRefusedBuiltinValue(context, diagnostic, refusedBuiltins, importedBuiltinRefusals))
      return false;
    if (repeatsRefusal(context, diagnostic, refusals, compilerErrors)) return false;
    if (repeatsStrictModeRefusal(context, diagnostic, compilerErrors)) return false;
    if (repeatsHostRefusal(context, diagnostic, compilerErrors)) return false;
    if (repeatsTypeParameterArgument(context, diagnostic, compilerErrors)) return false;
    if (repeatsTypeParameterRefusal(context, diagnostic, compilerErrors)) return false;
    if (repeatsReadonlyWrite(context, diagnostic, compilerErrors)) return false;
    if (repeatsPatternRefusal(context, diagnostic, compilerErrors)) return false;
    if (repeatsPlainValueRefusal(context, diagnostic, compilerErrors)) return false;
    if (isPlainFileListType(context, diagnostic)) return false;
    if (isPlainLiteralType(context, diagnostic, compilerErrors)) return false;
    if (isPlainOptionalRead(context, diagnostic, compilerErrors)) return false;
    if (repeatsRefusedListUses(context, diagnostic, compilerErrors)) return false;
    if (readsDeclarationAsValue(context, diagnostic, compilerErrors)) return false;
    if (
      isResultOfRefusedCycle(
        context,
        diagnostic,
        analysis.result.diagnostics.filter((d) => d.code === TS_CODES.RECURSION),
      )
    )
      return false;
    if (
      ruleCodeOf(context, diagnostic) === 2318 &&
      diagnostic.message.includes("'Promise'") &&
      compilerErrors.some((e) => e.code === 'TS8072' && insideDynamicImport(context, e.span))
    ) {
      return false;
    }
    const pair = SAME_MISTAKE.find((p) => p.typescript === ruleCodeOf(context, diagnostic));
    if (pair === undefined) return true;
    return !compilerErrors.some(
      (error) =>
        pair.typeshade.has(String(error.code)) && sameMistakeSpans(context, diagnostic, error),
    );
  });
  return [
    ...keptTypescript.map(
      (diagnostic) => foreignNameInRefusal(analysis.tree, diagnostic, compilerErrors) ?? diagnostic,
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

export function fromCompilerDiagnostic(
  text: string,
  uri: string,
  diagnostic: TsCompilerDiagnostic,
): TypeshadeDiagnostic {
  const span = spanForDiagnostic(text, diagnostic);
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
    range: rangeForSpan(text, span),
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
  text: string,
  fileName: string,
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
      .filter((d) => d.fileName === fileName)
      .map((d) => fromCompilerDiagnostic(text, uri, d))
  );
}
