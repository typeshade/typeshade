import ts from 'typescript';
import { spellShaderType } from './spell-type.js';

const FORMAT =
  ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

const SCALAR_SUFFIX = { '': 'f32', f: 'f32', i: 'i32', u: 'u32', b: 'bool' } as const;

function vectorName(n: string, suffix: string): string {
  if (suffix === 'f64') return spellShaderType({ kind: 'vec64', n: Number(n) as 2 | 3 | 4 });
  const elem = SCALAR_SUFFIX[suffix as keyof typeof SCALAR_SUFFIX];
  return spellShaderType({ kind: 'vec', n: Number(n) as 2 | 3 | 4, elem });
}

function matrixName(cols: string, rows: string): string {
  return spellShaderType({
    kind: 'mat',
    cols: Number(cols) as 2 | 3 | 4,
    rows: Number(rows) as 2 | 3 | 4,
    elem: 'f32',
  });
}

function splitArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '<' || c === '(' || c === '[' || c === '{') depth++;
    else if (c === '>' || c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  parts.push(text.slice(from).trim());
  return parts;
}

const componentSuffix = (t: string | undefined): string =>
  ({ i32: 'i', u32: 'u', bool: 'b', f64: 'f64' })[t ?? ''] ?? '';

const HELPERS: Readonly<Record<string, (args: readonly string[]) => string | undefined>> = {
  VecFor2: ([t]) => `vec2${componentSuffix(t)}`,
  VecFor3: ([t]) => `vec3${componentSuffix(t)}`,
  VecFor4: ([t]) => `vec4${componentSuffix(t)}`,
  VecElemOf: (args) =>
    ({ u32: args[1], i32: args[2], f64: args[3], bool: args[4] })[args[0] as 'u32'] ??
    args[args.length - 1],
  Vec4OfElem: ([elem]) => (elem === 'i32' ? 'vec4i' : elem === 'u32' ? 'vec4u' : 'vec4'),
  ScalarOf: ([first]) => first,
  Numeric: () => 'f32',
  BitcastArg: ([first]) => first,
  ReadView: ([first]) => first,
  StorageTexel: ([format]) =>
    format?.endsWith('uint"') ? 'vec4u' : format?.endsWith('sint"') ? 'vec4i' : 'vec4',
};

const PLAIN_HELPERS: ReadonlyMap<string, string> = new Map([
  ['TexelCoord2', 'vec2i'],
  ['TexelCoord3', 'vec3i'],
]);

function resolveLiteralConditional(text: string): string {
  const match = /^"(\w+)" extends "(\w+)" \? ([^:]+?) : ([\s\S]+)$/.exec(text);
  if (match === null) return text;
  return match[1] === match[2] ? match[3]! : match[4]!;
}

function resolveHelpers(text: string): string {
  let out = text;
  for (let pass = 0; pass < 4; pass++) {
    const next = out.replace(
      /\b([A-Z][A-Za-z0-9]*)<((?:[^<>]|<[^<>]*>)*)>/g,
      (whole, name: string, inner: string) =>
        HELPERS[name]?.(splitArguments(inner).map(resolveHelpers)) ?? whole,
    );
    if (next === out) break;
    out = next;
  }
  return resolveLiteralConditional(out)
    .replace(/\bNumeric\b/g, 'f32')
    .replace(/\b(TexelCoord[23])\b/g, (_, name: string) => PLAIN_HELPERS.get(name)!)
    .replace(/ \| undefined(?=[;}])/g, '');
}

export function tidyTypeText(text: string): string {
  return resolveHelpers(text)
    .replace(/\bvec([234])(f64|[fiub])?\b/g, (_, n: string, s: string | undefined) =>
      vectorName(n, s ?? ''),
    )
    .replace(/\bmat([234])x([234])(?:<f32>)?/g, (_, c: string, r: string) => matrixName(c, r))
    .replace(/\bnumber\b/g, 'f32')
    .replace(/\bboolean\b/g, 'bool');
}

export function rawTypeText(checker: ts.TypeChecker, type: ts.Type, at?: ts.Node): string {
  return checker.typeToString(type, at, FORMAT);
}

export function typeText(checker: ts.TypeChecker, type: ts.Type, at?: ts.Node): string {
  return tidyTypeText(rawTypeText(checker, type, at));
}

function firstOfTypeNode(
  checker: ts.TypeChecker,
  node: ts.TypeNode,
  depth = 0,
): string | undefined {
  if (depth > 4) return undefined;
  if (ts.isParenthesizedTypeNode(node)) return firstOfTypeNode(checker, node.type, depth + 1);
  if (ts.isUnionTypeNode(node)) return firstOfTypeNode(checker, node.types[0]!, depth + 1);
  if (ts.isTypeReferenceNode(node) && node.typeArguments === undefined) {
    const symbol = checker.getSymbolAtLocation(node.typeName);
    const alias = symbol?.declarations?.find(ts.isTypeAliasDeclaration);
    if (alias !== undefined && alias.typeParameters === undefined) {
      return firstOfTypeNode(checker, alias.type, depth + 1);
    }
  }
  return checker.typeToString(checker.getTypeFromTypeNode(node), undefined, FORMAT);
}

export function firstAdmittedText(
  checker: ts.TypeChecker,
  parameter: ts.TypeParameter,
): string | undefined {
  const declaration = parameter.symbol?.declarations?.find(ts.isTypeParameterDeclaration);
  if (declaration?.default !== undefined) return firstOfTypeNode(checker, declaration.default);
  if (declaration?.constraint === undefined) return undefined;
  if (declaration.constraint.kind === ts.SyntaxKind.NumberKeyword) return undefined;
  return firstOfTypeNode(checker, declaration.constraint);
}

export function substituteTypeParameters(
  text: string,
  replacements: ReadonlyMap<string, string>,
): string {
  let out = text;
  for (const [name, replacement] of replacements)
    out = out.replace(new RegExp(`\\b${name}\\b`, 'g'), replacement);
  return out;
}
