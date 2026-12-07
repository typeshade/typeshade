// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { typeKey } from '../../core/ir/types.js';
import { WGSL_BUILTIN_TYPES, type FixedTypeBuiltinName } from '../../core/sot.js';
import { MAX_CLIP_DISTANCES, attributeArgumentsOf, builtinNameOf } from './attribute-types.js';
import { checkBuiltinName } from './builtin-check.js';
import { TS_CODES } from './codes.js';
import { authorTypeText } from './context.js';
import { declaredTypeNames } from './decorated-form.js';
import { makeDiagnostic } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { mapTsTypeToShaderType } from './type-map.js';

export function shortBuiltinForm(ref: ts.TypeReferenceNode, sf: ts.SourceFile): string {
  const name = ref.typeArguments![0]!.getText(sf);
  const options = attributeArgumentsOf(ref).options;
  return `builtin<${name}${options === undefined ? '' : `, ${options.getText(sf)}`}>`;
}

export interface WrittenBuiltinType {
  readonly ref: ts.TypeReferenceNode;
  readonly name: string;
  readonly written: ts.TypeNode;
}

function isBuiltinType(node: ts.Node, declared: ReadonlySet<string>): node is ts.TypeReferenceNode {
  return (
    ts.isTypeReferenceNode(node) &&
    ts.isIdentifier(node.typeName) &&
    node.typeName.text === 'builtin' &&
    !declared.has('builtin')
  );
}

const found = new WeakMap<ts.SourceFile, readonly WrittenBuiltinType[]>();

export function writtenBuiltinTypes(sf: ts.SourceFile): readonly WrittenBuiltinType[] {
  const known = found.get(sf);
  if (known !== undefined) return known;
  const declared = declaredTypeNames(sf);
  const out: WrittenBuiltinType[] = [];
  const visit = (node: ts.Node): void => {
    if (isBuiltinType(node, declared)) {
      const name = builtinNameOf(node);
      const written = attributeArgumentsOf(node).value;
      if (name !== undefined && written !== undefined && Object.hasOwn(WGSL_BUILTIN_TYPES, name)) {
        const fixed = WGSL_BUILTIN_TYPES[name as FixedTypeBuiltinName];
        const type = mapTsTypeToShaderType(written, sf);
        if (type !== undefined && typeKey(type) === typeKey(fixed))
          out.push({ ref: node, name, written });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  found.set(sf, out);
  return out;
}

function declaredBy(ref: ts.TypeReferenceNode): ts.Node {
  const holder = ref.parent;
  const declares =
    (ts.isPropertySignature(holder) ||
      ts.isPropertyDeclaration(holder) ||
      ts.isParameter(holder)) &&
    holder.type === ref;
  return declares ? holder : ref;
}

function holdersOf(
  ref: ts.TypeReferenceNode,
  sf: ts.SourceFile,
  seen: Set<string> = new Set(),
): ts.Node[] {
  const alias = ref.parent;
  if (!ts.isTypeAliasDeclaration(alias) || alias.type !== ref) return [declaredBy(ref)];
  if (seen.has(alias.name.text)) return [ref];
  seen.add(alias.name.text);
  const holders: ts.Node[] = [ref];
  const visit = (node: ts.Node): void => {
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      node.typeName.text === alias.name.text
    )
      holders.push(...holdersOf(node, sf, seen));
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return holders;
}

export function warnWrittenBuiltinTypes(
  sf: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const { ref, name, written } of writtenBuiltinTypes(sf)) {
    const holders = holdersOf(ref, sf);
    if (
      diagnostics.some(
        (d) =>
          d.category === 'error' &&
          holders.some((h) => d.start >= h.getStart(sf) && d.start + d.length <= h.getEnd()),
      )
    )
      continue;
    const fixed = WGSL_BUILTIN_TYPES[name as FixedTypeBuiltinName];
    diagnostics.push(
      makeDiagnostic(
        sf,
        written,
        `"${name}" has the type WGSL gives it, ${authorTypeText(fixed)}: write ` +
          `${shortBuiltinForm(ref, sf)}, or run "tshc migrate".`,
        TS_CODES.ATTRIBUTE_NAME,
        'warning',
      ),
    );
  }
}

export function checkBuiltinTypeForms(
  sf: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const declared = declaredTypeNames(sf);
  const visit = (node: ts.Node): void => {
    if (isBuiltinType(node, declared)) {
      const name = builtinNameOf(node);
      if (name !== undefined && attributeArgumentsOf(node).value === undefined) {
        if (name === 'clip_distances') {
          diagnostics.push(
            makeDiagnostic(
              sf,
              node,
              `Builtin "clip_distances" has no single type: write ` +
                `builtin<"clip_distances", array<f32, N>> with N from 1 to ` +
                `${String(MAX_CLIP_DISTANCES)}.`,
              TS_CODES.TYPE_MISMATCH,
            ),
          );
        } else if (!Object.hasOwn(WGSL_BUILTIN_TYPES, name)) {
          checkBuiltinName(
            diagnostics,
            sf,
            (node.typeArguments![0] as ts.LiteralTypeNode).literal,
            name,
          );
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

export function isUntypedBuiltin(type: ts.TypeNode | undefined, sf: ts.SourceFile): boolean {
  if (type === undefined || !isBuiltinType(type, declaredTypeNames(sf))) return false;
  const name = builtinNameOf(type);
  return (
    name !== undefined &&
    attributeArgumentsOf(type).value === undefined &&
    !Object.hasOwn(WGSL_BUILTIN_TYPES, name)
  );
}
