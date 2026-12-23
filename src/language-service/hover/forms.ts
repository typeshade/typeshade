import type { SignatureDeclaration, TypeNode, TypeParameterDeclaration } from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode, isUnionTypeNode } from 'typescript/ast/is';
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
import { memoised, writtenText, type AmbientLibrary } from './ambient-library.js';
import {
  firstAdmittedText,
  substituteTypeParameters,
  tidyTypeText,
  typesOfNumbers,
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
  readonly declaration: SignatureDeclaration | undefined;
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
    declaration: undefined,
  };
}

function unionMembers(declaration: TypeParameterDeclaration): readonly string[] {
  const constraint = declaration.constraint;
  return constraint !== undefined && isUnionTypeNode(constraint)
    ? constraint.types.map((n) => tidyTypeText(writtenText(n)))
    : [];
}

const namesBool = (declaration: SignatureDeclaration): boolean =>
  declaration.parameters.some(
    (p) =>
      p.type !== undefined &&
      isTypeReferenceNode(p.type) &&
      isIdentifier(p.type.typeName) &&
      p.type.typeName.text === 'bool',
  );

const isGenericReference = (node: TypeNode): boolean =>
  isTypeReferenceNode(node) && node.typeArguments !== undefined;

function writtenParameterType(node: TypeNode | undefined): string {
  if (node === undefined) return 'any';
  if (!isUnionTypeNode(node)) return writtenText(node);
  return [...node.types]
    .sort((x, y) => Number(isGenericReference(x)) - Number(isGenericReference(y)))
    .map(writtenText)
    .join(' | ');
}

const SLOT_CALLS: ReadonlySet<string> = new Set(['uniform', 'storage']);

export function numberElement(name: string): 'i32' | 'u32' | undefined {
  if (SLOT_CALLS.has(name) || /^vec[234]i$/.test(name)) return 'i32';
  return /^vec[234]u$/.test(name) ? 'u32' : undefined;
}

export function declaredForm(
  library: AmbientLibrary,
  name: string,
  declaration: SignatureDeclaration,
): Form {
  const typeParameters = declaration.typeParameters ?? [];
  const replacements = new Map<string, string>();
  const boolean = /^vec[234]$/.test(name) && namesBool(declaration);
  let written = name;
  const numbers = typesOfNumbers(declaration.type);
  for (const p of typeParameters) {
    const first = numbers.has(p.name.text) ? 'f32' : firstAdmittedText(library, p);
    if (first !== undefined) replacements.set(p.name.text, first);
    else if (boolean) {
      replacements.set(p.name.text, 'bool');
      written = `${name}<bool>`;
    }
  }
  const element = numberElement(name);
  const tidied = (raw: string): string =>
    tidyTypeText(
      substituteTypeParameters(
        element === undefined ? raw : raw.replace(/\bnumber\b/g, element),
        replacements,
      ),
    ).replace(/ \| undefined$/, '');
  return {
    name: written,
    parameters: declaration.parameters.map((p) => ({
      name: p.name.getText(),
      type: tidied(writtenParameterType(p.type)),
      rest: p.dotDotDotToken !== undefined,
      optional: p.questionToken !== undefined,
    })),
    result: tidied(declaration.type === undefined ? 'void' : writtenText(declaration.type)),
    admitted: typeParameters
      .map((p) => ({ parameter: p.name.text, types: unionMembers(p) }))
      .filter((a) => a.types.length > 0),
    row: undefined,
    declaration,
  };
}

export const parameterText = (p: FormParameter): string =>
  `${p.rest ? '...' : ''}${p.name}${p.optional ? '?' : ''}: ${p.type}`;

export const formLine = (form: Form, prefix = 'function '): string =>
  `${prefix}${form.name}(${form.parameters.map(parameterText).join(', ')}): ${form.result}`;

export const ambientOverloads = (
  library: AmbientLibrary,
  name: string,
): readonly SignatureDeclaration[] => library.functions.get(name) ?? [];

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

export function formsOf(library: AmbientLibrary, name: string): readonly Form[] {
  return memoised(library, `forms:${name}`, () => {
    const fromRows = supportedRows(name)
      .map((row) => rowForm(row))
      .filter((f) => f !== undefined);
    const overloads = ambientOverloads(library, name);
    const needed =
      fromRows.length > 0
        ? overloads.filter((d) => (d.typeParameters ?? []).length === 0)
        : overloads;
    const declared = needed.map((d) => declaredForm(library, name, d));
    const known = new Set(supportedRows(name).flatMap(rowInstances).map(typesKey));
    const added = declared.filter((f) => !known.has(typesKey(f)));
    return distinct(fromRows.length > 0 ? [...fromRows, ...added] : declared);
  });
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
