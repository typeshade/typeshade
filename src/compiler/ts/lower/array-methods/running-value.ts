import type { Expression, SourceFile } from 'typescript/ast';
import { isArrowFunction, isFunctionExpression, isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { retargetDeclaredIntLit } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import { runningDouble } from '../../use-inference/running-double.js';
import { lowerIntoPlace } from '../counter-reading.js';
import { namedCallee } from '../local-functions/named-callee.js';
import { push } from './push.js';

export interface RunningValue {
  readonly type: ShaderType;
  readonly start: Expr | undefined;
}

export function runningValue(
  fn: Expression,
  held: boolean,
  init: Expression | undefined,
  elem: ShaderType,
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): RunningValue | undefined {
  const written = isArrowFunction(fn) || isFunctionExpression(fn) ? fn.parameters[0] : undefined;
  let taken: ShaderType | undefined;
  if (written?.type !== undefined) {
    taken = mapTsTypeToShaderType(written.type, sourceFile, diagnostics);
    if (taken === undefined) return undefined;
  } else if (!held && isIdentifier(fn)) {
    const named = namedCallee(fn, scope);
    const captured = named === undefined ? 0 : scope.capturesOf(named.name).length;
    taken = named?.params[captured]?.type;
  }
  if (init === undefined) return { type: taken ?? elem, start: undefined };
  const lowered = lowerIntoPlace(init, taken, sourceFile, scope, diagnostics);
  if (lowered === undefined) return undefined;
  const stated = taken ?? runningDouble(sourceFile, init, elem);
  const start = stated === undefined ? lowered : retargetDeclaredIntLit(lowered, init, stated);
  if (taken === undefined || typeKey(start.type) === typeKey(taken)) {
    return { type: taken ?? start.type, start };
  }
  return push(
    diagnostics,
    sourceFile,
    init,
    `"${shown}" starts from "${init.getText(sourceFile)}", a ${authorTypeText(start.type)}, ` +
      `and its function takes a ${authorTypeText(taken)} for the running value.`,
    TS_CODES.TYPE_MISMATCH,
  );
}
