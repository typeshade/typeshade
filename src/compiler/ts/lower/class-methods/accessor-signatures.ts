import { hasNoWrittenResult } from '../../abstract-const.js';
import { SyntaxKind } from 'typescript/ast';
import type { AccessorDeclaration, Node, PropertyDeclaration, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isClassLikeDeclaration,
  isGetAccessorDeclaration,
  isIdentifier,
  isNumericLiteral,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { structT, voidT } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { authorTypeText, classOfStruct } from '../../context.js';
import { parseReturnType } from '../function-signature.js';
import { parseParams } from '../function-signature/parameters.js';
import { markPatternParam, paramNameOf } from '../function-signature/pattern-parameter.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { writtenMemberName } from '../../class-names/member-names.js';
import { mapTsTypeToShaderType } from '../../type-map.js';
import type { MemberFunction } from './model.js';
import { pushDiag } from './push-diag.js';
import { accessorHalf } from './member-lookup.js';

export function callerClassRefusal(
  method: MemberFunction,
  declaredIn: string,
  caller: string,
  shown: string,
): string {
  const member = shown.split('.').pop() ?? shown;
  const statics = new Map<string, string>();
  const cls = method.parent;
  const typeOfStatic = (name: string): string => {
    const decl = isClassLikeDeclaration(cls)
      ? cls.members.find(
          (m): m is PropertyDeclaration =>
            isPropertyDeclaration(m) &&
            isStaticMember(m) &&
            isIdentifier(m.name) &&
            m.name.text === name,
        )
      : undefined;
    if (decl?.type !== undefined) return decl.type.getText();
    const init = decl?.initializer;
    if (init !== undefined && (isNumericLiteral(init) || isPrefixUnaryExpression(init))) {
      return 'f32';
    }
    if (init !== undefined && isCallExpression(init)) return init.expression.getText();
    return 'f32';
  };
  const walk = (n: Node): void => {
    if (
      isPropertyAccessExpression(n) &&
      n.expression.kind === SyntaxKind.ThisKeyword &&
      isIdentifier(n.name)
    ) {
      statics.set(n.name.text, typeOfStatic(n.name.text));
    }
    n.forEachChild(walk);
  };
  if (method.body !== undefined) walk(method.body);
  const members = ['new (): C', ...[...statics].map(([k, t]) => `${k}: ${t}`)].join('; ');
  const params = method.parameters.map((p) => p.getText()).join(', ');
  const declaredType = authorTypeText(structT(declaredIn));
  return (
    `"${classOfStruct(declaredIn).written}.${member}" builds its value with "new this()", so ` +
    `"${classOfStruct(caller).written}.${member}()" returns a ${authorTypeText(structT(caller))}, ` +
    `but it is declared to return a ${declaredType}, which is the type the editor ` +
    `gives the call. Declare the class the call names: static ${member}<C extends ${declaredType}>` +
    `(this: { ${members} }${params === '' ? '' : `, ${params}`}): C`
  );
}

function otherHalf(node: AccessorDeclaration): AccessorDeclaration | undefined {
  const written = writtenMemberName(node.name);
  const want = isGetAccessorDeclaration(node) ? 'set' : 'get';
  const parent = node.parent;
  if (!isClassLikeDeclaration(parent)) return undefined;
  return parent.members.find(
    (m): m is AccessorDeclaration =>
      accessorHalf(m) === want &&
      writtenMemberName((m as AccessorDeclaration).name) === written &&
      isStaticMember(m) === isStaticMember(node),
  );
}

export function accessorSignature(
  node: AccessorDeclaration,
  half: 'get' | 'set',
  shown: string,
  selfT: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
):
  | { params: FuncDecl['params'][number][]; ret: ShaderType; infers?: true; fromGetter?: true }
  | undefined {
  const pair = otherHalf(node);
  const pairType = (): ShaderType | undefined => {
    const t =
      pair === undefined ? undefined : half === 'get' ? pair.parameters[0]?.type : pair.type;
    if (t === undefined) return undefined;
    if (t.kind === SyntaxKind.ThisType) return selfT;
    return mapTsTypeToShaderType(t, sourceFile, undefined);
  };
  if (half === 'get') {
    if (node.type === undefined || hasNoWrittenResult(node, sourceFile)) {
      const inferred = pairType();
      if (inferred !== undefined) return { params: [], ret: inferred };
      return { params: [], ret: voidT, infers: true };
    }
    if (node.type.kind === SyntaxKind.ThisType) return { params: [], ret: selfT };
    const ret = parseReturnType(node.type, sourceFile, diagnostics, structs, undefined);
    return ret === undefined ? undefined : { params: [], ret };
  }
  const value = node.parameters[0];
  if (value === undefined) return undefined;
  if (value.type !== undefined) {
    const params = parseParams(node.parameters, sourceFile, diagnostics, structs, undefined, {
      owner: shown,
      forbidSelf: true,
    });
    return params === undefined ? undefined : { params, ret: voidT };
  }
  const inferred = pairType();
  const name = paramNameOf(value, sourceFile);
  if (name === 'self_') {
    pushDiag(
      diagnostics,
      sourceFile,
      value,
      `"self_" is a name ${shown} gives its object in the emitted function; rename the parameter.`,
    );
    return undefined;
  }
  const param = { name, type: inferred ?? voidT };
  markPatternParam(param, value);
  return inferred === undefined
    ? { params: [param], ret: voidT, fromGetter: true }
    : { params: [param], ret: voidT };
}
