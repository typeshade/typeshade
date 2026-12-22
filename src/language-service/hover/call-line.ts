import ts from 'typescript';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { resolveBuiltinRow } from '../../core/builtins/resolve.js';
import { f32T, i32T, typeEq, u32T, type ShaderType } from '../../core/ir/types.js';
import { paramName } from '../builtin-signatures.js';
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
}

export interface CallContext {
  readonly checker: ts.TypeChecker;
  readonly sourceFile: ts.SourceFile;
  readonly analysis: CompileTsSourceResult;
}

export interface SelectedForm {
  readonly form: Form;
  readonly index: number;
  readonly source: 'compiler' | 'checker';
}

function checkerTypeText(checker: ts.TypeChecker, node: ts.Node): string {
  const type = checker.getTypeAtLocation(node);
  if ((type.flags & ts.TypeFlags.NumberLike) !== 0) return 'f32';
  if ((type.flags & ts.TypeFlags.BooleanLike) !== 0) return 'bool';
  return readViewName(checker, type, node) ?? tidyTypeText(checker.typeToString(type, node));
}

function parametersOf(
  signature: ts.Signature | undefined,
  types: readonly string[],
  names: readonly string[],
): readonly FormParameter[] {
  const declared = signature?.parameters ?? [];
  const rest = signature?.getDeclaration().parameters.at(-1)?.dotDotDotToken !== undefined;
  return types.flatMap((type, i): FormParameter[] => {
    const fixed = rest ? declared.length - 1 : declared.length;
    if (rest && i > fixed) return [];
    const name = (i < fixed || !rest ? names[i] : declared[fixed]?.name) ?? `arg${String(i)}`;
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
  checker: ts.TypeChecker,
  forms: readonly Form[],
  signature: ts.Signature | undefined,
  row: Form['row'],
): number {
  const exact = forms.findIndex(
    (f) =>
      (row !== undefined && f.row === row) ||
      (signature !== undefined && f.signature?.getDeclaration() === signature.getDeclaration()),
  );
  if (exact >= 0 || signature === undefined || forms[0] === undefined) return exact;
  const line = formLine(declaredForm(checker, baseName(forms[0].name), signature));
  return forms.findIndex((f) => formLine(f) === line);
}

const baseName = (name: string): string => name.replace(/<.*$/, '');

function omitted(form: Form, written: number): readonly FormParameter[] {
  return form.parameters.slice(written).filter((p) => !p.rest);
}

const NAMED_ELEMENT: Readonly<Record<string, string>> = { i: 'i32', u: 'u32', b: 'bool' };

const LITERAL_TYPES: readonly ShaderType[] = [f32T, i32T, u32T];

const isNumericLiteral = (e: ts.Expression): boolean =>
  ts.isNumericLiteral(e) || (ts.isPrefixUnaryExpression(e) && ts.isNumericLiteral(e.operand));

function rowAtCall(
  name: string,
  call: ts.CallExpression,
  args: readonly ShaderType[],
  result: ShaderType,
): ReturnType<typeof resolveBuiltinRow> {
  const exact = resolveBuiltinRow(name, args);
  const open = call.arguments.flatMap((a, i) => (isNumericLiteral(a) ? [i] : []));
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
  call: ts.CallExpression,
  result: ShaderType,
  name: string,
): readonly ShaderType[] {
  if (result.kind !== 'vec' || (call.typeArguments === undefined && !/^vec[234]/.test(name)))
    return args;
  const element: ShaderType = { kind: 'scalar', scalar: result.elem };
  return args.map((t) => (t.kind === 'scalar' ? element : t));
}

function withTypeArguments(
  name: string,
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
): string {
  const written = call.typeArguments?.map((t) => t.getText(sourceFile));
  return written === undefined ? name : `${name}<${written.join(', ')}>`;
}

export function selectAtCall(
  context: CallContext,
  target: CallTarget,
  call: ts.CallExpression,
): SelectedForm | undefined {
  const { checker, sourceFile, analysis } = context;
  const name = withTypeArguments(target.name, call, sourceFile);
  const signature = checker.getResolvedSignature(call);
  const resolved =
    signature === undefined || signature.declaration === undefined ? undefined : signature;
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
        index: indexOfForm(checker, target.forms, undefined, row.row),
        source: 'compiler',
      };
    }
    if (resolved === undefined) return undefined;
    const index = indexOfForm(checker, target.forms, resolved, undefined);
    const base = target.forms[index] ?? declaredForm(checker, target.name, resolved);
    const form: Form = {
      ...base,
      name,
      parameters: [
        ...parametersOf(
          resolved,
          retyped(args, call, result, target.name).map(spell),
          resolved.parameters.map((p) => p.name),
        ),
        ...omitted(base, args.length),
      ],
      result: spell(result),
    };
    return { form, index, source: 'compiler' };
  }
  if (resolved === undefined) return undefined;
  const index = indexOfForm(checker, target.forms, resolved, undefined);
  const base = target.forms[index] ?? declaredForm(checker, target.name, resolved);
  const element = NAMED_ELEMENT[/^vec[234]([iub])$/.exec(target.name)?.[1] ?? ''];
  const scalar = (text: string): string =>
    element !== undefined && /^(?:f32|i32|u32|bool)$/.test(text) ? element : text;
  const parameters = [
    ...parametersOf(
      resolved,
      call.arguments.map((a) => scalar(checkerTypeText(checker, a))),
      resolved.parameters.map((p) => p.name),
    ),
    ...omitted(base, call.arguments.length),
  ];
  const generic = call.typeArguments === undefined && base.name.includes('<');
  const result = generic
    ? base.result
    : (readViewName(checker, resolved.getReturnType(), call) ??
      tidyTypeText(checker.typeToString(resolved.getReturnType(), call)));
  const texts = [result, ...parameters.map((p) => p.type)];
  if (texts.some((t) => /\bany\b/.test(t))) return undefined;
  return {
    form: { ...base, name: generic ? base.name : name, parameters, result },
    index,
    source: 'checker',
  };
}

export function lineAtCall(
  context: CallContext,
  target: CallTarget,
  call: ts.CallExpression,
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
