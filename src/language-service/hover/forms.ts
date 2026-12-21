import ts from 'typescript';
import type { CoreDefRow } from '../../core/builtins/coredef-types.js';
import {
  admittedTypes,
  firstAdmittedBind,
  instantiateRowType,
  supportedRows,
} from '../../core/builtins/resolve.js';
import { parseRowType } from '../../core/builtins/row-types.js';
import { voidT } from '../../core/ir/types.js';
import { paramName } from '../builtin-signatures.js';
import { AMBIENT_LIB_URI } from '../host.js';
import {
  firstAdmittedText,
  substituteTypeParameters,
  rawTypeText,
  tidyTypeText,
} from './declared-types.js';
import { spellShaderType } from './spell-type.js';

export interface FormParameter {
  readonly name: string;
  readonly type: string;
  readonly rest: boolean;
  readonly optional: boolean;
}

export interface Admitted {
  readonly parameter: string;
  readonly types: readonly string[];
}

export interface Form {
  readonly name: string;
  readonly parameters: readonly FormParameter[];
  readonly result: string;
  readonly admitted: readonly Admitted[];
  readonly row: CoreDefRow | undefined;
  readonly signature: ts.Signature | undefined;
}

const plain = (name: string, type: string): FormParameter => ({
  name,
  type,
  rest: false,
  optional: false,
});

function rowForm(
  row: CoreDefRow,
  bind: Readonly<Record<string, string>> = firstAdmittedBind(row),
): Form | undefined {
  const spell = (type: string): string | undefined => {
    const parsed = parseRowType(type);
    const instance = parsed === undefined ? undefined : instantiateRowType(parsed, bind);
    if (instance === undefined) return undefined;
    return instance.kind === 'void' ? 'void' : spellShaderType(instance);
  };
  const types = row.params.map((p) => spell(p.type));
  const result = row.ret === '' ? spellShaderType(voidT) : spell(row.ret);
  if (result === undefined || types.some((t) => t === undefined)) return undefined;
  return {
    name: row.name,
    parameters: types.map((type, i) => plain(paramName(row, i), type!)),
    result: result === 'void' ? 'void' : result,
    admitted: Object.entries(admittedTypes(row)).map(([parameter, admitted]) => ({
      parameter,
      types: admitted,
    })),
    row,
    signature: undefined,
  };
}

function unionMembers(checker: ts.TypeChecker, parameter: ts.TypeParameter): readonly string[] {
  const constraint = parameter.symbol?.declarations?.find(
    ts.isTypeParameterDeclaration,
  )?.constraint;
  const node =
    constraint !== undefined && ts.isUnionTypeNode(constraint) ? constraint.types : undefined;
  return node === undefined
    ? []
    : node.map((n) =>
        tidyTypeText(checker.typeToString(checker.getTypeFromTypeNode(n), undefined)),
      );
}

export function declaredForm(checker: ts.TypeChecker, name: string, signature: ts.Signature): Form {
  const typeParameters = signature.getTypeParameters() ?? [];
  const replacements = new Map<string, string>();
  for (const p of typeParameters) {
    const first = firstAdmittedText(checker, p);
    if (first !== undefined) replacements.set(p.symbol.name, first);
  }
  const declaration = signature.getDeclaration();
  const text = (type: ts.Type): string =>
    tidyTypeText(substituteTypeParameters(rawTypeText(checker, type), replacements)).replace(
      / \| undefined$/,
      '',
    );
  return {
    name,
    parameters: signature.parameters.map((symbol, i) => {
      const written = declaration.parameters[i];
      return {
        name: symbol.name,
        type: text(checker.getTypeOfSymbolAtLocation(symbol, declaration)),
        rest: written?.dotDotDotToken !== undefined,
        optional: written?.questionToken !== undefined,
      };
    }),
    result: text(signature.getReturnType()),
    admitted: typeParameters
      .map((p) => ({ parameter: p.symbol.name, types: unionMembers(checker, p) }))
      .filter((a) => a.types.length > 0),
    row: undefined,
    signature,
  };
}

export const parameterText = (p: FormParameter): string =>
  `${p.rest ? '...' : ''}${p.name}${p.optional ? '?' : ''}: ${p.type}`;

export const formLine = (form: Form, prefix = 'function '): string =>
  `${prefix}${form.name}(${form.parameters.map(parameterText).join(', ')}): ${form.result}`;

export function ambientSignatures(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  name: string,
): readonly ts.Signature[] {
  const symbol = checker.resolveName(name, sourceFile, ts.SymbolFlags.Value, false);
  if (symbol === undefined) return [];
  const ambient = (symbol.declarations ?? []).every(
    (d) => d.getSourceFile().fileName === AMBIENT_LIB_URI,
  );
  return ambient ? checker.getTypeOfSymbolAtLocation(symbol, sourceFile).getCallSignatures() : [];
}

const typesKey = (form: Form): string =>
  `${form.parameters.map((p) => p.type).join(',')}:${form.result}`;

function rowInstances(row: CoreDefRow): readonly Form[] {
  const admitted = Object.entries(admittedTypes(row));
  const first = firstAdmittedBind(row);
  const binds = admitted.reduce<readonly Record<string, string>[]>(
    (all, [name, types]) => all.flatMap((b) => types.map((t) => ({ ...b, [name]: t }))),
    [first],
  );
  return binds.flatMap((bind) => rowForm(row, bind) ?? []);
}

const memo = new WeakMap<ts.TypeChecker, Map<string, readonly Form[]>>();

function distinct(forms: readonly Form[]): readonly Form[] {
  const seen = new Set<string>();
  return forms.filter((f) => {
    const key = formLine(f);
    if (key.includes(' infer ')) return false;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function formsOf(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  name: string,
): readonly Form[] {
  const memoised = memo.get(checker)?.get(name);
  if (memoised !== undefined) return memoised;
  const fromRows = supportedRows(name)
    .map((row) => rowForm(row))
    .filter((f) => f !== undefined);
  const declared = ambientSignatures(checker, sourceFile, name).map((s) =>
    declaredForm(checker, name, s),
  );
  const known = new Set(supportedRows(name).flatMap(rowInstances).map(typesKey));
  const added = declared.filter(
    (f) => (f.signature?.getTypeParameters() ?? []).length === 0 && !known.has(typesKey(f)),
  );
  const forms = distinct(fromRows.length > 0 ? [...fromRows, ...added] : declared);
  if (!memo.has(checker)) memo.set(checker, new Map());
  memo.get(checker)!.set(name, forms);
  return forms;
}

export function overloadsSuffix(forms: readonly Form[]): string {
  const more = forms.length - 1;
  if (more <= 0) return '';
  return ` (+${String(more)} overload${more === 1 ? '' : 's'})`;
}

export function admittedSentence(form: Form): string {
  const sentences = form.admitted
    .filter((a) => a.types.length > 0)
    .map((a) => {
      const quoted = a.types.map((t) => `\`${t}\``);
      const list =
        quoted.length === 1
          ? quoted[0]!
          : `${quoted.slice(0, -1).join(', ')} or ${quoted[quoted.length - 1]!}`;
      return `\`${a.parameter}\` is ${list}.`;
    });
  return sentences.join(' ');
}
