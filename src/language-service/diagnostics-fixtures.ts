import { createTypeshadeLanguageServiceWith, analyzeSourceFile } from './service.js';
import { compileTsProgram } from '../compiler/ts/source-file.js';
import type { DocumentAnalysis } from './service/types.js';
import type { TypeshadeDiagnostic } from './types.js';

export const URI = 'a.ts';

export function diagnosticsOf(source: string, merge = true): readonly TypeshadeDiagnostic[] {
  const service = createTypeshadeLanguageServiceWith({}, analyzeSourceFile, { merge });
  service.openDocument(URI, source);
  return service.getDiagnostics(URI);
}

export function typeScriptHalfOf(source: string): readonly TypeshadeDiagnostic[] {
  return diagnosticsOf(source, false).filter((d) => d.source === 'typescript');
}

export function typeScriptDiagnosticsOf(source: string): string[] {
  return typeScriptHalfOf(source).map((d) => `TS${d.code}: ${d.message}`);
}

export const entry = (
  body: string,
  signature = 'v: vec3, s: f32, a: vec3, b: vec3, c: vec4, m: mat4',
): string => `"use typeshade"\nexport function f(${signature}): void {\n${body}\n}\n`;

export function analysisOf(text: string, fileName?: string): DocumentAnalysis {
  const { result, sourceFile, hostName } = compileTsProgram(text, { fileName, emit: false });
  return { result, tree: sourceFile, fileName: hostName };
}
