import type {
  CallExpression,
  Expression,
  Node,
  SignatureDeclaration,
  SourceFile,
} from 'typescript/ast';
import { isNumericLiteral, isPrefixUnaryExpression } from 'typescript/ast/is';
import { TypeFlags, type Signature, type Type } from 'typescript/sync';
import { sameNode, type AmbientLibrary } from './ambient-library.js';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { resolveBuiltinRow } from '../../core/builtins/resolve.js';
import { f32T, i32T, typeEq, u32T, type ShaderType } from '../../core/ir/types.js';
import { paramName } from '../builtin-signatures.js';
import { doubleQuoted } from '../quick-info/printed-text.js';
import type { ProgramView } from '../session/program-view.js';
import { tidyTypeText } from './declared-types.js';
import { declaredForm, formLine, overloadsSuffix, type Form, type FormParameter } from './forms.js';
import { callTypesAt } from './call-types.js';
import { readViewName } from './read-view.js';
import { spellShaderType } from './spell-type.js';

export interface CallTarget {
  readonly name: string;
  readonly prefix: string;
  readonly forms: readonly Form[];
  readonly rows: boolean;
  readonly library: AmbientLibrary;
}

export interface CallContext {
  readonly view: ProgramView;
  readonly sourceFile: SourceFile;
  readonly analysis: CompileTsSourceResult;
}

export interface SelectedForm {
  readonly form: Form;
  readonly index: number;
  readonly source: 'compiler' | 'checker';
  readonly declaration: SignatureDeclaration | undefined;
}

function spelledType(view: ProgramView, type: Type, at: Node): string {
  return (
    readViewName(view, type, at) ?? tidyTypeText(doubleQuoted(view.checker.typeToString(type, at)))
  );
}

function checkerTypeText(view: ProgramView, node: Node): string {
  const type = view.checker.getTypeAtLocation(node);
  if ((type.flags & TypeFlags.NumberLike) !== 0) return 'f32';
  if ((type.flags & TypeFlags.BooleanLike) !== 0) return 'bool';
  return spelledType(view, type, node);
}

function parametersOf(
  declaration: SignatureDeclaration,
  types: readonly string[],
): readonly FormParameter[] {
  const names = declaration.parameters.map((p) => p.name.getText());
  const rest = declaration.parameters.at(-1)?.dotDotDotToken !== undefined;
  return types.flatMap((type, i): FormParameter[] => {
    const fixed = rest ? names.length - 1 : names.length;
    if (rest && i > fixed) return [];
    const name = (i < fixed || !rest ? names[i] : names[fixed]) ?? `arg${String(i)}`;
    return [
      {
        name,
        type: rest && i >= fixed ? `${type}[]` : type,
        rest: rest && i >= fixed,
        optional: false,
      },
    ];
  });
}

export function indexOfForm(
  library: AmbientLibrary,
  forms: readonly Form[],
  declaration: SignatureDeclaration | undefined,
  row: Form['row'],
): number {
  const exact = forms.findIndex(
    (f) =>
      (row !== undefined && f.row === row) ||
      (declaration !== undefined && sameNode(f.declaration, declaration)),
  );
  if (exact >= 0 || declaration === undefined || forms[0] === undefined) return exact;
  const line = formLine(declaredForm(library, baseName(forms[0].name), declaration));
  return forms.findIndex((f) => formLine(f) === line);
}

function instantiatedIndex(
  view: ProgramView,
  forms: readonly Form[],
  call: CallExpression,
  signature: Signature,
): number {
  const { checker } = view;
  const text = (type: Type): string =>
    tidyTypeText(doubleQuoted(checker.typeToString(type, call))).replace(/ \| undefined$/, '');
  const parameters = signature
    .getParameters()
    .map((p) => `${p.name}: ${text(checker.getTypeOfSymbolAtLocation(p, call))}`);
  const name = forms[0]?.name.replace(/<.*$/, '') ?? '';
  const line = `function ${name}(${parameters.join(', ')}): ${text(signature.getReturnType())}`;
  return forms.findIndex((f) => formLine(f) === line);
}

export function resolvedDeclaration(
  view: ProgramView,
  call: CallExpression,
): { readonly signature: Signature; readonly declaration: SignatureDeclaration } | undefined {
  const signature = view.checker.getResolvedSignature(call);
  const declaration = signature.declaration?.resolve(view.project) as
    SignatureDeclaration | undefined;
  return declaration === undefined ? undefined : { signature, declaration };
}

const baseName = (name: string): string => name.replace(/<.*$/, '');

function omitted(form: Form, written: number): readonly FormParameter[] {
  return form.parameters.slice(written).filter((p) => !p.rest);
}

const NAMED_ELEMENT: Readonly<Record<string, string>> = { i: 'i32', u: 'u32', b: 'bool' };

const LITERAL_TYPES: readonly ShaderType[] = [f32T, i32T, u32T];

const isNumberLiteral = (e: Expression): boolean =>
  isNumericLiteral(e) || (isPrefixUnaryExpression(e) && isNumericLiteral(e.operand));

function rowAtCall(
  name: string,
  call: CallExpression,
  args: readonly ShaderType[],
  result: ShaderType,
): ReturnType<typeof resolveBuiltinRow> {
  const exact = resolveBuiltinRow(name, args);
  const open = call.arguments.flatMap((a, i) => (isNumberLiteral(a) ? [i] : []));
  if (exact !== undefined || open.length === 0 || open.length > 4) return exact;
  let variants: ShaderType[][] = [[...args]];
  for (const i of open)
    variants = variants.flatMap((v) =>
      LITERAL_TYPES.map((t) => v.map((x, j) => (j === i ? t : x))),
    );
  return variants
    .map((v) => resolveBuiltinRow(name, v))
    .find((r) => r?.ret !== undefined && typeEq(r.ret, result));
}

function retyped(
  args: readonly ShaderType[],
  call: CallExpression,
  result: ShaderType,
  name: string,
): readonly ShaderType[] {
  if (result.kind !== 'vec' || (call.typeArguments === undefined && !/^vec[234]/.test(name)))
    return args;
  const element: ShaderType = { kind: 'scalar', scalar: result.elem };
  return args.map((t) => (t.kind === 'scalar' ? element : t));
}

function withTypeArguments(name: string, call: CallExpression, sourceFile: SourceFile): string {
  const written = call.typeArguments?.map((t) => t.getText(sourceFile));
  return written === undefined ? name : `${name}<${written.join(', ')}>`;
}

export function selectAtCall(
  context: CallContext,
  target: CallTarget,
  call: CallExpression,
): SelectedForm | undefined {
  const { view, sourceFile, analysis } = context;
  const { library } = target;
  const name = withTypeArguments(target.name, call, sourceFile);
  const resolved = resolvedDeclaration(view, call);
  const types = callTypesAt(analysis, sourceFile, call);
  const spell = (t: ShaderType): string => spellShaderType(t);
  if (types.result !== undefined && types.args.every((t): t is ShaderType => t !== undefined)) {
    const result = types.result;
    const args = types.args as readonly ShaderType[];
    const row = target.rows ? rowAtCall(target.name, call, args, result) : undefined;
    if (row !== undefined) {
      const parameters = row.params.map((t, i): FormParameter => ({
        name: paramName(row.row, i),
        type: spell(t),
        rest: false,
        optional: false,
      }));
      const base = target.forms.find((f) => f.row === row.row);
      if (base === undefined) return undefined;
      const form: Form = { ...base, name, parameters, result: spell(result) };
      return {
        form,
        index: indexOfForm(library, target.forms, undefined, row.row),
        source: 'compiler',
        declaration: resolved?.declaration,
      };
    }
    if (resolved === undefined) return undefined;
    const declared = indexOfForm(library, target.forms, resolved.declaration, undefined);
    const index =
      declared >= 0 ? declared : instantiatedIndex(view, target.forms, call, resolved.signature);
    const base = target.forms[index] ?? declaredForm(library, target.name, resolved.declaration);
    const form: Form = {
      ...base,
      name,
      parameters: [
        ...parametersOf(resolved.declaration, retyped(args, call, result, target.name).map(spell)),
        ...omitted(base, args.length),
      ],
      result: spell(result),
    };
    return { form, index, source: 'compiler', declaration: resolved.declaration };
  }
  if (resolved === undefined) return undefined;
  const declared = indexOfForm(library, target.forms, resolved.declaration, undefined);
  const index =
    declared >= 0 ? declared : instantiatedIndex(view, target.forms, call, resolved.signature);
  const base = target.forms[index] ?? declaredForm(library, target.name, resolved.declaration);
  const element = NAMED_ELEMENT[/^vec[234]([iub])$/.exec(target.name)?.[1] ?? ''];
  const scalar = (text: string): string =>
    element !== undefined && /^(?:f32|i32|u32|bool)$/.test(text) ? element : text;
  const parameters = [
    ...parametersOf(
      resolved.declaration,
      call.arguments.map((a) => scalar(checkerTypeText(view, a))),
    ),
    ...omitted(base, call.arguments.length),
  ];
  const generic = call.typeArguments === undefined && base.name.includes('<');
  const result = generic
    ? base.result
    : spelledType(view, resolved.signature.getReturnType(), call);
  const texts = [result, ...parameters.map((p) => p.type)];
  if (texts.some((t) => /\bany\b/.test(t))) return undefined;
  return {
    form: { ...base, name: generic ? base.name : name, parameters, result },
    index,
    source: 'checker',
    declaration: resolved.declaration,
  };
}

export function lineAtCall(
  context: CallContext,
  target: CallTarget,
  call: CallExpression,
): string | undefined {
  const selected = selectAtCall(context, target, call);
  return selected === undefined ? undefined : formLine(selected.form, target.prefix);
}

export function lineAway(target: CallTarget): string | undefined {
  const first = target.forms[0];
  return first === undefined
    ? undefined
    : `${formLine(first, target.prefix)}${overloadsSuffix(target.forms)}`;
}
