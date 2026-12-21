import type { SignatureDeclaration, SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode, isUnionTypeNode } from 'typescript/ast/is';
import {
  SymbolFlags,
  type Signature,
  type Symbol,
  type Type,
  type TypeParameter,
} from 'typescript/sync';
import { doubleQuoted } from '../quick-info/printed-text.js';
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
import type { ProgramView } from '../session/program-view.js';
import { ambientDeclarationsOf } from './ambient-declarations.js';
import {
  firstAdmittedText,
  substituteTypeParameters,
  rawTypeText,
  tidyTypeText,
  typeParameterDeclarationOf,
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
  readonly signature: Signature | undefined;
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

function unionMembers(view: ProgramView, parameter: TypeParameter): readonly string[] {
  const constraint = typeParameterDeclarationOf(view, parameter)?.constraint;
  const node =
    constraint !== undefined && isUnionTypeNode(constraint) ? constraint.types : undefined;
  return node === undefined
    ? []
    : node.map((n) =>
        tidyTypeText(doubleQuoted(view.checker.typeToString(view.checker.getTypeFromTypeNode(n)))),
      );
}

const namesBool = (declaration: SignatureDeclaration): boolean =>
  declaration.parameters.some(
    (p) =>
      p.type !== undefined &&
      isTypeReferenceNode(p.type) &&
      isIdentifier(p.type.typeName) &&
      p.type.typeName.text === 'bool',
  );

const typeParameterName = (p: TypeParameter): string => p.getSymbol()?.name ?? '';

const isGenericReference = (node: TypeNode): boolean =>
  isTypeReferenceNode(node) && node.typeArguments !== undefined;

export function declaredForm(view: ProgramView, name: string, signature: Signature): Form {
  const { checker } = view;
  const typeParameters = signature.getTypeParameters();
  const replacements = new Map<string, string>();
  const declaration = signature.declaration?.resolve(view.project) as SignatureDeclaration;
  const boolean = /^vec[234]$/.test(name) && namesBool(declaration);
  let written = name;
  for (const p of typeParameters) {
    const first = firstAdmittedText(view, p);
    if (first !== undefined) replacements.set(typeParameterName(p), first);
    else if (boolean) {
      replacements.set(typeParameterName(p), 'bool');
      written = `${name}<bool>`;
    }
  }
  const element =
    /^vec[234]([iu])$/.exec(name)?.[1] === 'i'
      ? 'i32'
      : /^vec[234]u$/.test(name)
        ? 'u32'
        : undefined;
  const tidied = (raw: string): string =>
    tidyTypeText(
      substituteTypeParameters(
        element === undefined ? raw : raw.replace(/\bnumber\b/g, element),
        replacements,
      ),
    ).replace(/ \| undefined$/, '');
  const text = (type: Type): string => tidied(rawTypeText(view, type));
  const parameterType = (symbol: Symbol, i: number): string => {
    const written = declaration.parameters[i]?.type;
    return written !== undefined && isUnionTypeNode(written)
      ? tidied(
          [...written.types]
            .sort((x, y) => Number(isGenericReference(x)) - Number(isGenericReference(y)))
            .map((member) => rawTypeText(view, checker.getTypeFromTypeNode(member)))
            .join(' | '),
        )
      : text(checker.getTypeOfSymbolAtLocation(symbol, declaration));
  };
  return {
    name: written,
    parameters: signature.getParameters().map((symbol, i) => {
      return {
        name: symbol.name,
        type: parameterType(symbol, i),
        rest: declaration.parameters[i]?.dotDotDotToken !== undefined,
        optional: declaration.parameters[i]?.questionToken !== undefined,
      };
    }),
    result: text(signature.getReturnType()),
    admitted: typeParameters
      .map((p) => ({ parameter: typeParameterName(p), types: unionMembers(view, p) }))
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
  view: ProgramView,
  sourceFile: SourceFile,
  name: string,
  ambient?: Symbol,
): readonly Signature[] {
  const symbol = ambient ?? view.checker.resolveName(name, SymbolFlags.Value, sourceFile, false);
  if (symbol === undefined) return [];
  if (ambient === undefined && ambientDeclarationsOf(view, symbol) === undefined) return [];
  return view.checker.getTypeOfSymbolAtLocation(symbol, sourceFile).getCallSignatures();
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

const memo = new WeakMap<object, Map<string, readonly Form[]>>();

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
  view: ProgramView,
  sourceFile: SourceFile,
  name: string,
  ambient?: Symbol,
): readonly Form[] {
  const { checker } = view;
  const memoised = memo.get(checker)?.get(name);
  if (memoised !== undefined) return memoised;
  const fromRows = supportedRows(name)
    .map((row) => rowForm(row))
    .filter((f) => f !== undefined);
  const signatures = ambientSignatures(view, sourceFile, name, ambient);
  const needed =
    fromRows.length > 0 ? signatures.filter((s) => s.getTypeParameters().length === 0) : signatures;
  const declared = needed.map((s) => declaredForm(view, name, s));
  const known = new Set(supportedRows(name).flatMap(rowInstances).map(typesKey));
  const added = declared.filter((f) => !known.has(typesKey(f)));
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
