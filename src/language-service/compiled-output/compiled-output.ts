import { emitGlslModule, emitGlslStages } from '../../core/backends/glsl.js';
import { externPartOf } from '../../compiler/ts/host-functions/registry.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { backendDiagnostic } from '../../compiler/ts/diagnostic.js';
import { renderPart } from '../../compiler/ts/render-part.js';
import { emittedStructDecls } from '../../compiler/ts/structs.js';
import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import { documentDiagnostics } from '../diagnostics/document-diagnostics.js';
import { fromCompilerDiagnostic } from '../diagnostics.js';
import type { DocumentAnalyses } from '../service/document-analyses.js';
import type { LanguageSession } from '../session/language-session.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeCompiledOutput } from '../types.js';

export function getCompiledOutput(
  view: ProgramView,
  session: LanguageSession,
  analyses: DocumentAnalyses,
  uri: string,
  target: TypeshadeCompiledOutput['target'],
  merge: boolean,
): TypeshadeCompiledOutput | undefined {
  const sourceFile = view.sourceFile(uri);
  const entry = analyses.entryOf(uri);
  if (sourceFile === undefined || entry === undefined) return undefined;
  const { analysis } = entry;
  const fileName = normalizeSourcePath(uri);
  const diagnostics = [...documentDiagnostics(view, session, analyses, uri, merge)];
  for (const diagnostic of analysis.diagnostics) {
    if (diagnostic.fileName === fileName) continue;
    const importedText = view.plan.programTextOf(diagnostic.fileName);
    if (importedText !== undefined) {
      diagnostics.push(fromCompilerDiagnostic(importedText, diagnostic.fileName, diagnostic));
    }
  }
  const hasError =
    diagnostics.some((d) => d.severity === 'error') ||
    analysis.diagnostics.some((d) => d.category === 'error');
  let outputText = '';
  if (!hasError) {
    const moduleDecl = {
      consts: [...analysis.consts],
      structs: emittedStructDecls(analysis.structs),
      bindings: [...analysis.bindings],
      funcs: [...analysis.funcs],
      overrides: [...analysis.overrides],
      vars: [...analysis.vars],
      enables: [...analysis.enables],
      ...externPartOf(analysis.funcs),
    };
    let wgsl: string | undefined;
    try {
      wgsl = emitModule(moduleDecl);
    } catch (e) {
      diagnostics.push(
        fromCompilerDiagnostic(sourceFile.text, uri, backendDiagnostic(sourceFile, e)),
      );
    }
    if (wgsl !== undefined) {
      if (target === 'wgsl') outputText = wgsl;
      else {
        const hasRenderEntry = moduleDecl.funcs.some(
          (f) => f.stage === 'vertex' || f.stage === 'fragment',
        );
        try {
          const stage = target === 'glsl-vertex' ? 'vertex' : 'fragment';
          outputText = hasRenderEntry
            ? emitGlslStages(renderPart(moduleDecl))[stage]
            : emitGlslModule(moduleDecl, stage);
        } catch (e) {
          if (hasRenderEntry)
            diagnostics.push(
              fromCompilerDiagnostic(
                sourceFile.text,
                uri,
                backendDiagnostic(sourceFile, e, 'warning'),
              ),
            );
        }
      }
    }
  }
  return { target, text: outputText, diagnostics };
}
