// Implements: Rule 8.25 (docs/language-design.md; traced in reqs/).
// Implements: Rule 6.7 (docs/language-design.md; traced in reqs/).
import { ts } from './api/index.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { mapTsTypeToShaderType } from './type-map.js';
import { typeKey } from '../../core/ir/types.js';
import { WGSL_BUILTIN_TYPES, type FixedTypeBuiltinName } from '../../core/sot.js';
import { refuseOptionsOutsidePlaces } from './options-object/outside-places.js';
import { writesAnObject } from './object-reference/places.js';

export const STAGE_DECORATORS: ReadonlySet<string> = new Set([
  'vertex',
  'fragment',
  'compute',
  'workgroup_size',
]);
export const ATTRIBUTE_DECORATORS: ReadonlySet<string> = new Set([
  'builtin',
  'location',
  'interpolate',
  'invariant',
  'blend_src',
]);
export const QUALIFIER_DECORATORS: ReadonlySet<string> = new Set(['inout', 'out']);

export function decoratorParts(
  d: ts.Decorator,
  sf: ts.SourceFile,
): { name: string; args: string[] } {
  const e = d.expression;
  if (ts.isIdentifier(e)) return { name: e.text, args: [] };
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression))
    return { name: e.expression.text, args: e.arguments.map((a) => a.getText(sf)) };
  return { name: d.getText(sf), args: [] };
}

function isFixedBuiltinType(name: string | undefined, type: string): boolean {
  const id = name?.replace(/^['"`]|['"`]$/g, '');
  if (id === undefined || !Object.hasOwn(WGSL_BUILTIN_TYPES, id)) return false;
  const sf = ts.createSourceFile('t.ts', `type T = ${type};`, ts.ScriptTarget.ES2022, true);
  const alias = sf.statements[0];
  if (alias === undefined || !ts.isTypeAliasDeclaration(alias)) return false;
  const mapped = mapTsTypeToShaderType(alias.type, sf);
  return (
    mapped !== undefined &&
    typeKey(mapped) === typeKey(WGSL_BUILTIN_TYPES[id as FixedTypeBuiltinName])
  );
}

export function attributeTypeOf(
  attrs: readonly { name: string; args: readonly string[] }[],
  type: string,
): string | undefined {
  let out = type;
  const builtin = attrs.find((a) => a.name === 'builtin');
  const location = attrs.find((a) => a.name === 'location');
  const options: string[] = [];
  for (const a of attrs) {
    if (a.name === 'invariant') options.push('invariant: true');
    if (a.name === 'interpolate')
      options.push(`interpolate: ${a.args.length === 1 ? a.args[0] : `[${a.args.join(', ')}]`}`);
    if (a.name === 'blend_src') options.push(`blend_src: ${a.args[0]}`);
  }
  const third = options.length > 0 ? `, { ${options.join('; ')} }` : '';
  if (builtin) {
    out = isFixedBuiltinType(builtin.args[0], type)
      ? `builtin<${builtin.args[0]}${third}>`
      : `builtin<${builtin.args[0]}, ${out}${third}>`;
  } else if (location) out = `location<${location.args[0]}, ${out}${third}>`;
  else if (options.length > 0) return undefined;
  return out === type ? undefined : out;
}

function writtenDecorators(node: ts.Node): readonly ts.Decorator[] {
  const modifiers = (node as { modifiers?: readonly ts.ModifierLike[] }).modifiers ?? [];
  return modifiers.filter(ts.isDecorator);
}

function isModuleFunction(node: ts.Node): node is ts.FunctionDeclaration {
  return (
    ts.isFunctionDeclaration(node) &&
    node.name !== undefined &&
    (ts.isSourceFile(node.parent) || ts.isModuleBlock(node.parent))
  );
}

export interface DecoratedForm {
  readonly decorator: ts.Decorator;
  readonly message: string;
}

const NEXT = 'is the decorated form, which the next release refuses';
const MIGRATE = 'or run "tshc migrate" (change 0111).';

function memberSentence(
  d: ts.Decorator,
  member: ts.ParameterDeclaration | ts.PropertyDeclaration,
  sf: ts.SourceFile,
): string {
  const written = `"${d.getText(sf)}" ${NEXT}`;
  const ours = writtenDecorators(member)
    .map((x) => decoratorParts(x, sf))
    .filter((p) => ATTRIBUTE_DECORATORS.has(p.name));
  const type =
    member.type === undefined ? undefined : attributeTypeOf(ours, member.type.getText(sf));
  if (type !== undefined)
    return `${written}: write "${member.name.getText(sf)}: ${type}", ${MIGRATE}`;
  return `${written}: write the attribute in the type, as "builtin<…>" or "location<…>", ${MIGRATE}`;
}

const found = new WeakMap<ts.SourceFile, readonly DecoratedForm[]>();

export function decoratedForms(sf: ts.SourceFile): readonly DecoratedForm[] {
  const known = found.get(sf);
  if (known !== undefined) return known;
  const out: DecoratedForm[] = [];
  const visit = (node: ts.Node): void => {
    if (isModuleFunction(node)) {
      for (const p of node.parameters) {
        for (const d of writtenDecorators(p)) {
          const name = decoratorParts(d, sf).name;
          if (ATTRIBUTE_DECORATORS.has(name))
            out.push({ decorator: d, message: memberSentence(d, p, sf) });
        }
      }
    }
    if (ts.isPropertyDeclaration(node) && ts.isClassLike(node.parent)) {
      for (const d of writtenDecorators(node)) {
        if (ATTRIBUTE_DECORATORS.has(decoratorParts(d, sf).name))
          out.push({ decorator: d, message: memberSentence(d, node, sf) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  found.set(sf, out);
  return out;
}

export function usesDecoratedForm(sf: ts.SourceFile): boolean {
  return decoratedForms(sf).length > 0;
}

export function warnDecoratedForm(sf: ts.SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  for (const { decorator, message } of decoratedForms(sf)) {
    const start = decorator.getStart(sf);
    const end = decorator.getEnd();
    if (diagnostics.some((d) => d.start >= start && d.start + d.length <= end)) continue;
    diagnostics.push(makeDiagnostic(sf, decorator, message, TS_CODES.ATTRIBUTE_NAME, 'warning'));
  }
}

export function isQualifierTypeForm(node: ts.Node, declared: ReadonlySet<string>): boolean {
  return (
    ts.isTypeReferenceNode(node) &&
    ts.isIdentifier(node.typeName) &&
    QUALIFIER_DECORATORS.has(node.typeName.text) &&
    !declared.has(node.typeName.text)
  );
}

export function declaredTypeNames(sf: ts.SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (
      (ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name !== undefined
    )
      out.add(node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function removedQualifierSentence(written: string, object: boolean, remedy: string): string {
  return object
    ? `"${written}" was removed (change 0142): an object parameter is the caller's object with ` +
        `no mark. ${remedy}`
    : `"${written}" was removed (change 0142): a number, a bool, a vector and a matrix are ` +
        `values. Return the value, and write [a, b] = f(a, b) for more than one.`;
}

export function refuseRemovedQualifiers(
  sf: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const visit = (node: ts.Node): void => {
    if (ts.isParameter(node) && ts.isFunctionLike(node.parent)) {
      for (const d of writtenDecorators(node)) {
        const name = decoratorParts(d, sf).name;
        if (!QUALIFIER_DECORATORS.has(name) || !ts.isIdentifier(d.expression)) continue;
        diagnostics.push(
          makeDiagnostic(
            sf,
            d,
            removedQualifierSentence(
              `@${name}`,
              writesAnObject(node.type, sf),
              `Delete "@${name}".`,
            ),
            TS_CODES.REFERENCE,
          ),
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

export function refuseQualifierTypes(sf: ts.SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  refuseOptionsOutsidePlaces(sf, diagnostics);
  const declared = declaredTypeNames(sf);
  const visit = (node: ts.Node): void => {
    if (isQualifierTypeForm(node, declared)) {
      diagnostics.push(
        makeDiagnostic(
          sf,
          node,
          qualifierTypeSentence(node as ts.TypeReferenceNode, sf),
          TS_CODES.ATTRIBUTE_NAME,
        ),
      );
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

function qualifierTypeSentence(ref: ts.TypeReferenceNode, sf: ts.SourceFile): string {
  const value = ref.typeArguments?.[0];
  const written = ref.getText(sf);
  const p = ref.parent;
  if (ts.isParameter(p) && p.type === ref && ts.isIdentifier(p.name))
    return removedQualifierSentence(
      written,
      writesAnObject(value, sf),
      `Delete "${(ref.typeName as ts.Identifier).text}<>" and write the type: ` +
        `"${p.name.text}: ${value?.getText(sf) ?? 'T'}".`,
    );
  return (
    `"${written}" was removed (change 0142): it was the type form of a parameter qualifier, ` +
    `and here the type is "${value?.getText(sf) ?? 'T'}". Write that type.`
  );
}
