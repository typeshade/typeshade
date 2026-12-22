import ts from "typescript";
import { nodeAtPosition } from "../positions.js";
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from "../types.js";
import { spanOfNode } from "./spans.js";
import type { DiagnosticFilterContext } from "./types.js";

function signatureAt(
  sourceFile: ts.SourceFile,
  span: TypeshadeTextSpan,
): ts.FunctionDeclaration | undefined {
  const found = ts.findAncestor(
    nodeAtPosition(sourceFile, span.start),
    (n): n is ts.FunctionDeclaration => ts.isFunctionDeclaration(n),
  );
  const container = found?.parent;
  if (
    found === undefined ||
    found.body !== undefined ||
    container === undefined
  )
    return undefined;
  return ts.isSourceFile(container) || ts.isModuleBlock(container)
    ? found
    : undefined;
}

function hasBody(signature: ts.FunctionDeclaration): boolean {
  const { parent } = signature;
  if (!ts.isSourceFile(parent) && !ts.isModuleBlock(parent)) return false;
  return parent.statements.some(
    (s) =>
      ts.isFunctionDeclaration(s) &&
      s.body !== undefined &&
      s.name?.text === signature.name?.text,
  );
}

export function sameFunctionWithNoBody(
  { sourceFile }: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean {
  if (diagnostic.uri !== error.uri) return false;
  const signature = signatureAt(sourceFile, diagnostic.span);
  const refused = signatureAt(sourceFile, error.span);
  if (signature === undefined || refused === undefined) return false;
  const whole = spanOfNode(refused, sourceFile);
  return (
    whole.start === error.span.start &&
    whole.length === error.span.length &&
    signature.parent === refused.parent &&
    signature.name?.text === refused.name?.text &&
    !hasBody(refused)
  );
}
