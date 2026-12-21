import ts from 'typescript';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { resolveBuiltinRow } from '../../core/builtins/resolve.js';
import type { ShaderType } from '../../core/ir/types.js';
import { paramName } from '../builtin-signatures.js';
import { tidyTypeText } from './declared-types.js';
import { formLine, overloadsSuffix, type Form, type FormParameter } from './forms.js';
import { callTypesAt } from './call-types.js';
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
  return tidyTypeText(checker.typeToString(type, node));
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

function indexOfForm(
  forms: readonly Form[],
  signature: ts.Signature | undefined,
  row: Form['row'],
): number {
  const found = forms.findIndex(
    (f) =>
      (row !== undefined && f.row === row) ||
      (signature !== undefined && f.signature?.getDeclaration() === signature.getDeclaration()),
  );
  return Math.max(found, 0);
}

function omitted(form: Form, written: number): readonly FormParameter[] {
  return form.parameters.slice(written).filter((p) => !p.rest);
}

export function selectAtCall(
  context: CallContext,
  target: CallTarget,
  call: ts.CallExpression,
): SelectedForm | undefined {
  const { checker, sourceFile, analysis } = context;
  const typeArguments = call.typeArguments?.map((t) => t.getText(sourceFile));
  const name =
    typeArguments === undefined ? target.name : `${target.name}<${typeArguments.join(', ')}>`;
  const signature = checker.getResolvedSignature(call);
  const resolved =
    signature === undefined || signature.declaration === undefined ? undefined : signature;
  const types = callTypesAt(analysis, sourceFile, call);
  const lowered =
    types.result !== undefined && types.args.every((t): t is ShaderType => t !== undefined);
  const spell = (t: ShaderType): string => spellShaderType(t);
  if (lowered) {
    const args = types.args as readonly ShaderType[];
    const row = target.rows ? resolveBuiltinRow(target.name, args) : undefined;
    if (row !== undefined) {
      const parameters = row.params.map((t, i): FormParameter => ({
        name: paramName(row.row, i),
        type: spell(t),
        rest: false,
        optional: false,
      }));
      const form: Form = {
        ...(target.forms.find((f) => f.row === row.row) ?? target.forms[0]!),
        name,
        parameters,
        result: spell(types.result!),
      };
      return { form, index: indexOfForm(target.forms, undefined, row.row), source: 'compiler' };
    }
    if (resolved !== undefined) {
      const index = indexOfForm(target.forms, resolved, undefined);
      const base = target.forms[index] ?? target.forms[0]!;
      const form: Form = {
        ...base,
        name,
        parameters: [
          ...parametersOf(
            resolved,
            args.map(spell),
            resolved.parameters.map((p) => p.name),
          ),
          ...omitted(base, args.length),
        ],
        result: spell(types.result!),
      };
      return { form, index, source: 'compiler' };
    }
    return undefined;
  }
  if (resolved === undefined) return undefined;
  const index = indexOfForm(target.forms, resolved, undefined);
  const base = target.forms[index] ?? target.forms[0];
  if (base === undefined) return undefined;
  const form: Form = {
    ...base,
    name,
    parameters: [
      ...parametersOf(
        resolved,
        call.arguments.map((a) => checkerTypeText(checker, a)),
        resolved.parameters.map((p) => p.name),
      ),
      ...omitted(base, call.arguments.length),
    ],
    result: tidyTypeText(checker.typeToString(resolved.getReturnType(), call)),
  };
  return { form, index, source: 'checker' };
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
