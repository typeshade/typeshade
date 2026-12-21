import { logicalTypeKey as typeKey } from '../optional.js';
import { ts } from '../api/index.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { voidT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { optionalDeclaredType, fitsOptional } from '../optional.js';

function typeAliasNamed(name: string, at: ts.Node): ts.TypeAliasDeclaration | undefined {
  for (let n: ts.Node | undefined = at.parent; n !== undefined; n = n.parent) {
    if (ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isBlock(n)) {
      for (const st of n.statements) {
        if (ts.isTypeAliasDeclaration(st) && st.name.text === name) return st;
      }
    }
  }
  return undefined;
}

export function functionTypeOf(type: ts.TypeNode | undefined): ts.FunctionTypeNode | undefined {
  const seen = new Set<ts.Node>();
  let t = type;
  while (t !== undefined && !seen.has(t)) {
    seen.add(t);
    if (ts.isParenthesizedTypeNode(t)) {
      t = t.type;
      continue;
    }
    if (ts.isFunctionTypeNode(t)) return t;
    if (ts.isTypeReferenceNode(t) && ts.isIdentifier(t.typeName) && t.typeArguments === undefined) {
      const alias = typeAliasNamed(t.typeName.text, t);
      if (alias === undefined || alias.typeParameters !== undefined) return undefined;
      t = alias.type;
      continue;
    }
    return undefined;
  }
  return undefined;
}

export class FunctionParams extends Set<number> {
  constructor(readonly parameters: readonly ts.ParameterDeclaration[]) {
    super();
  }
}

export function functionParams(fn: ts.SignatureDeclarationBase): ReadonlySet<number> {
  const out = new FunctionParams(fn.parameters);
  fn.parameters.forEach((p, i) => {
    if (functionTypeOf(p.type) !== undefined) out.add(i);
  });
  return out;
}

export interface FunctionShape {
  readonly params: readonly ShaderType[];
  readonly omittable?: readonly boolean[];
  readonly ret: ShaderType | undefined;
  readonly text: string;
}

export function shapeOf(
  t: ts.FunctionTypeNode,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): FunctionShape | undefined {
  const text = t.getText(sourceFile);
  const params: ShaderType[] = [];
  const omittable: boolean[] = [];
  for (const p of t.parameters) {
    if (p.type === undefined || functionTypeOf(p.type) !== undefined) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          p,
          p.type === undefined
            ? `The function type "${text}" names each parameter's type: write "${p.name.getText(sourceFile)}: f32".`
            : `The function type "${text}" takes a function, and a function may take one only as a parameter of its own (Rule 8.18).`,
          TS_CODES.FUNCTION_SHAPE,
        ),
      );
      return undefined;
    }
    const mapped = optionalDeclaredType(
      mapTsTypeToShaderType(p.type, sourceFile, diagnostics),
      p.questionToken,
      `parameter "${p.name.getText(sourceFile)}?" of "${text}"`,
      sourceFile,
      diagnostics,
      authorTypeText,
    );
    if (mapped === undefined) return undefined;
    params.push(mapped);
    omittable.push(p.questionToken !== undefined);
  }
  if (t.type.kind === ts.SyntaxKind.VoidKeyword) return { params, omittable, ret: voidT, text };
  const ret = mapTsTypeToShaderType(t.type, sourceFile, diagnostics);
  if (ret === undefined) return undefined;
  return { params, omittable, ret, text };
}

// Why: TypeScript lets a function take fewer parameters than the type passes; a named function
// here may not, since each call of it passes them all, and an arrow written in the call is given the rest.
export function misfit(
  params: readonly ShaderType[],
  ret: ShaderType,
  shape: FunctionShape,
): string | undefined {
  if (params.length !== shape.params.length) {
    return `takes ${String(params.length)} argument(s), and "${shape.text}" passes ${String(shape.params.length)}`;
  }
  for (const [i, t] of params.entries()) {
    if (typeKey(t) !== typeKey(shape.params[i]!)) {
      return `takes ${authorTypeText(t)} for argument ${String(i + 1)}, where "${shape.text}" passes ${authorTypeText(shape.params[i]!)}`;
    }
  }
  if (
    shape.ret !== undefined &&
    typeKey(shape.ret) !== 'void' &&
    typeKey(ret) !== typeKey(shape.ret) &&
    !fitsOptional(ret, shape.ret)
  ) {
    return `returns ${authorTypeText(ret)}, where "${shape.text}" returns ${authorTypeText(shape.ret)}`;
  }
  return undefined;
}
