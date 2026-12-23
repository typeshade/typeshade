// Implements: Rule 8.23 (docs/language-design.md; traced in reqs/).
import { NodeFlags } from 'typescript/ast';
import type { Expression, Node, SourceFile, TypeNode, VariableDeclaration } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isCallExpression,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isReturnStatement,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { StructDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { authorTypeText } from '../../context.js';
import { keysOf } from '../../key-types.js';
import { optionalInner } from '../../optional.js';
import { refuseRuntimeArraySignature } from '../runtime-array.js';
import {
  fillFormOf,
  fromFormOf,
  isFloat32ArrayNew,
  unparenthesized,
} from '../array-constructor/form.js';
import type { DeclaredFunction } from '../declared-function.js';

export const MADE_ELEMENTS: ReadonlySet<string> = new Set(['f32', 'i32', 'u32']);

export const MADE_ADMITS =
  'an array of f32, i32 or u32, of a vector of them, or of a struct of these is';

export function madeElementAdmitted(
  t: ShaderType,
  structByName: (name: string) => StructDecl | undefined,
): boolean {
  if (t.kind === 'scalar') return MADE_ELEMENTS.has(t.scalar) && keysOf(t) === undefined;
  if (t.kind === 'vec') return MADE_ELEMENTS.has(t.elem);
  if (t.kind !== 'struct' || optionalInner(t) !== undefined) return false;
  const fields = structByName(t.name)?.fields ?? [];
  return fields.length > 0 && fields.every((f) => madeElementAdmitted(f.type, structByName));
}

export function isMadeForm(e: Expression): boolean {
  const x = unparenthesized(e);
  if (isNewExpression(x)) return isFloat32ArrayNew(x);
  return isCallExpression(x) && (fillFormOf(x) !== undefined || fromFormOf(x) !== undefined);
}

export function isGrownForm(decl: VariableDeclaration): boolean {
  const init = decl.initializer;
  return (
    decl.type !== undefined &&
    init !== undefined &&
    isArrayLiteralExpression(init) &&
    init.elements.length === 0
  );
}

function returnsName(body: Node, name: string): boolean {
  let found = false;
  const visit = (n: Node): void => {
    if (found || isFunctionLike(n)) return;
    if (isReturnStatement(n) && n.expression !== undefined) {
      const e = unparenthesized(n.expression);
      if (isIdentifier(e) && e.text === name) found = true;
    }
    n.forEachChild(visit);
  };
  body.forEachChild(visit);
  return found;
}

export type MadeResult =
  | { readonly kind: 'kernel'; readonly decl: VariableDeclaration }
  | { readonly kind: 'elsewhere'; readonly decl: VariableDeclaration };

export function madeCandidate(
  node: DeclaredFunction,
  mayBeKernel: boolean,
): MadeResult | undefined {
  const body = node.body;
  if (body === undefined) return undefined;
  let found: VariableDeclaration | undefined;
  const visit = (n: Node): void => {
    if (found !== undefined || isFunctionLike(n)) return;
    if (
      isVariableDeclaration(n) &&
      isIdentifier(n.name) &&
      n.initializer !== undefined &&
      isVariableDeclarationList(n.parent) &&
      (n.parent.flags & NodeFlags.Const) !== 0 &&
      (isMadeForm(n.initializer) || isGrownForm(n)) &&
      returnsName(body, n.name.text)
    )
      found = n;
    n.forEachChild(visit);
  };
  body.forEachChild(visit);
  if (found === undefined) return undefined;
  return { kind: mayBeKernel ? 'kernel' : 'elsewhere', decl: found };
}

export function refuseResultArray(
  mapped: ShaderType | undefined,
  typeNode: TypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structByName: (name: string) => StructDecl | undefined,
  made: MadeResult['kind'] | undefined,
): boolean {
  if (made === 'elsewhere' && mapped?.kind === 'array' && mapped.size === undefined) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        typeNode,
        `This function makes and returns ${authorTypeText(mapped)}, an array whose length the ` +
          `call gives. Only an exported kernel function makes such an array; in a helper or ` +
          `an entry it is not supported yet.`,
        TS_CODES.UNSUPPORTED,
      ),
    );
    return true;
  }
  if (made === 'kernel' && mapped?.kind === 'array' && mapped.size === undefined) {
    const elem = mapped.elem;
    if (madeElementAdmitted(elem, structByName)) return false;
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        typeNode,
        `This function makes and returns ${authorTypeText(mapped)}, an array of ` +
          `${authorTypeText(elem)} whose length the call gives. An array of ` +
          `${authorTypeText(elem)} made this way is not supported yet; ${MADE_ADMITS}.`,
        TS_CODES.UNSUPPORTED,
      ),
    );
    return true;
  }
  return refuseRuntimeArraySignature(
    mapped,
    { kind: 'result' },
    typeNode,
    sourceFile,
    diagnostics,
    structByName,
  );
}
