import { logicalTypeKey as typeKey } from '../optional.js';
import ts from 'typescript';
import type { ShaderType } from '../../../core/ir/types.js';
import { voidT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { optionalDeclaredType, fitsOptional, optionalInner } from '../optional.js';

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
  readonly rest?: ShaderType;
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
  let rest: ShaderType | undefined;
  for (const p of t.parameters) {
    if (p.dotDotDotToken !== undefined && p.type !== undefined && ts.isArrayTypeNode(p.type)) {
      rest = mapTsTypeToShaderType(p.type.elementType, sourceFile, diagnostics);
      if (rest === undefined) return undefined;
      continue;
    }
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
  const withRest = rest === undefined ? {} : { rest };
  if (t.type.kind === ts.SyntaxKind.VoidKeyword) {
    return { params, omittable, ...withRest, ret: voidT, text };
  }
  const ret = mapTsTypeToShaderType(t.type, sourceFile, diagnostics);
  if (ret === undefined) return undefined;
  return { params, omittable, ...withRest, ret, text };
}

// Why: TypeScript lets a function take fewer parameters than the type passes; a named function
// here may not, unless the type names an optional or a rest parameter, and then the call drops the rest.
export function misfitParameters(
  params: readonly ShaderType[],
  shape: Pick<FunctionShape, 'params' | 'omittable' | 'rest' | 'text'>,
  hasDefault: (i: number) => boolean = () => false,
): string | undefined {
  const elastic = shape.rest !== undefined || shape.omittable?.some(Boolean) === true;
  const tooMany = shape.rest === undefined && params.length > shape.params.length;
  if (elastic ? tooMany : params.length !== shape.params.length) {
    return `takes ${String(params.length)} argument(s), and "${shape.text}" passes ${String(shape.params.length)}`;
  }
  for (const [i, t] of params.entries()) {
    const passed = shape.params[i] ?? shape.rest!;
    const inner = shape.omittable?.[i] === true ? optionalInner(passed) : undefined;
    const takesDefault = inner !== undefined && hasDefault(i) && typeKey(t) === typeKey(inner);
    if (typeKey(t) !== typeKey(passed) && !takesDefault) {
      return `takes ${authorTypeText(t)} for argument ${String(i + 1)}, where "${shape.text}" passes ${authorTypeText(passed)}`;
    }
  }
  return undefined;
}

export function misfit(
  params: readonly ShaderType[],
  ret: ShaderType,
  shape: FunctionShape,
  hasDefault: (i: number) => boolean = () => false,
): string | undefined {
  const parameters = misfitParameters(params, shape, hasDefault);
  if (parameters !== undefined) return parameters;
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
