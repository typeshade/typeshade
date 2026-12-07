import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isRemovedQualifierOnParameter } from '../builtin-check.js';
import { unreadDecoratorRefusal, unreadDecoratorSite } from './unread-site.js';
import { refuseAttributeBehindName } from '../options-object/attribute-behind-name.js';
import { refuseOptionsOutsidePlaces } from '../options-object/outside-places.js';

export function checkDeclarationDecorators(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
): void {
  refuseOptionsOutsidePlaces(sourceFile, diagnostics);
  refuseAttributeBehindName(sourceFile, diagnostics);
  const visit = (node: ts.Node): void => {
    const site = unreadDecoratorSite(node);
    if (site !== undefined && ts.canHaveModifiers(node)) {
      for (const d of node.modifiers ?? []) {
        if (ts.isDecorator(d) && !isRemovedQualifierOnParameter(d))
          diagnostics.push(unreadDecoratorRefusal(sourceFile, d, site));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}
