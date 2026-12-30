// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import type { ElasticShape } from '../lower/omitted-arguments.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { zeroOfInner, type StructLookup } from '../optional/values.js';
import { authorTypeText } from '../written-context.js';

const MADE = 'no_function';

function hasZero(type: ShaderType, structs: StructLookup): boolean {
  switch (type.kind) {
    case 'scalar':
    case 'f64':
    case 'vec':
    case 'vec64':
    case 'mat':
      return true;
    case 'array':
      return (
        type.size !== undefined && type.sizeOverride === undefined && hasZero(type.elem, structs)
      );
    case 'struct':
      return structs(type.name)?.fields.every((field) => hasZero(field.type, structs)) === true;
    default:
      return false;
  }
}

export function takesTheArguments(
  node: Expression,
  decl: FuncDecl,
  shown: string,
  shape: ElasticShape,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const mark = scope.hoistMark();
  const opts = { shown, shape, takesDerived: true };
  const call = lowerUserCall(node, decl, sourceFile, scope, diagnostics, opts);
  scope.takeHoisted(mark);
  return call !== undefined;
}

export function resultOfNoMember(
  node: Expression,
  type: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const structs: StructLookup = (name) => scope.structByName(name);
  if (type.kind === 'void' || hasZero(type, structs)) {
    const body: Stmt[] =
      type.kind === 'void' ? [] : [{ s: 'return', expr: zeroOfInner(type, structs) }];
    const build = (name: string): FuncDecl => ({ name, params: [], ret: type, body });
    const made = scope.buildFunction(`${MADE}:${typeKey(type)}`, MADE, MADE, [], build);
    return made && { op: 'call', type, fn: made.name, args: [], declRef: made };
  }
  const message =
    `"${node.getText(sourceFile)}" calls a function value, and no function of this program has its ` +
    `type. The call would give ${authorTypeText(type)}, and no value of that type can stand for ` +
    `its result. This is not supported yet. Hold a function of that type, or remove the call.`;
  diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED));
  return undefined;
}
