// Implements: Rule 6.6 (docs/language-design.md; traced in reqs/).
import type {
  LiteralTypeNode,
  Node,
  SourceFile,
  TypeNode,
  TypeReferenceNode,
} from 'typescript/ast';
import {
  isIdentifier,
  isParameterDeclaration,
  isParenthesizedTypeNode,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { typeKey } from '../../core/ir/types.js';
import { WGSL_BUILTIN_TYPES, type FixedTypeBuiltinName } from '../../core/sot.js';
import {
  MAX_CLIP_DISTANCES,
  attributeArgumentsOf,
  builtinNameOf,
  isAttributeType,
} from './attribute-types.js';
import { checkBuiltinName } from './builtin-check.js';
import { TS_CODES } from './codes.js';
import { authorTypeText } from './context.js';
import { declaredTypeNames } from './decorated-form.js';
import { makeDiagnostic } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { mapTsTypeToShaderType } from './type-map.js';
import { fileRunTable } from './source-file/run-state.js';

export function shortBuiltinForm(ref: TypeReferenceNode, sf: SourceFile): string {
  const name = ref.typeArguments![0]!.getText(sf);
  const options = attributeArgumentsOf(ref).options;
  return `builtin<${name}${options === undefined ? '' : `, ${options.getText(sf)}`}>`;
}

export interface WrittenBuiltinType {
  readonly ref: TypeReferenceNode;
  readonly name: string;
  readonly written: TypeNode;
}

function isBuiltinType(node: Node, declared: ReadonlySet<string>): node is TypeReferenceNode {
  return (
    isTypeReferenceNode(node) &&
    isIdentifier(node.typeName) &&
    node.typeName.text === 'builtin' &&
    !declared.has('builtin')
  );
}

const found = fileRunTable<readonly WrittenBuiltinType[]>();

export function writtenBuiltinTypes(sf: SourceFile): readonly WrittenBuiltinType[] {
  const known = found.get(sf);
  if (known !== undefined) return known;
  const declared = declaredTypeNames(sf);
  const out: WrittenBuiltinType[] = [];
  const visit = (node: Node): void => {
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
    node.forEachChild(visit);
  };
  visit(sf);
  found.set(sf, out);
  return out;
}

function outermostOf(ref: TypeReferenceNode): TypeNode {
  let outer: TypeNode = ref;
  while (
    isParenthesizedTypeNode(outer.parent) ||
    (isTypeReferenceNode(outer.parent) && isAttributeType(outer.parent))
  )
    outer = outer.parent;
  return outer;
}

function declaredBy(outer: TypeNode): Node {
  const holder = outer.parent;
  const declares =
    (isPropertySignatureDeclaration(holder) ||
      isPropertyDeclaration(holder) ||
      isParameterDeclaration(holder)) &&
    holder.type === outer;
  return declares ? holder : outer;
}

const usesByName = fileRunTable<ReadonlyMap<string, readonly TypeReferenceNode[]>>();

function usesOf(sf: SourceFile, name: string): readonly TypeReferenceNode[] {
  let table = usesByName.get(sf);
  if (table === undefined) {
    const built = new Map<string, TypeReferenceNode[]>();
    const visit = (node: Node): void => {
      if (isTypeReferenceNode(node) && isIdentifier(node.typeName)) {
        const uses = built.get(node.typeName.text);
        if (uses === undefined) built.set(node.typeName.text, [node]);
        else uses.push(node);
      }
      node.forEachChild(visit);
    };
    visit(sf);
    table = built;
    usesByName.set(sf, table);
  }
  return table.get(name) ?? [];
}

function holdersOf(ref: TypeReferenceNode, sf: SourceFile, seen: Set<string> = new Set()): Node[] {
  const outer = outermostOf(ref);
  const alias = outer.parent;
  if (!isTypeAliasDeclaration(alias) || alias.type !== outer) return [declaredBy(outer)];
  if (seen.has(alias.name.text)) return [outer];
  seen.add(alias.name.text);
  const holders: Node[] = [outer];
  for (const use of usesOf(sf, alias.name.text)) holders.push(...holdersOf(use, sf, seen));
  return holders;
}

export function warnWrittenBuiltinTypes(sf: SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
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
          `${shortBuiltinForm(ref, sf)}, or run "typeshade migrate".`,
        TS_CODES.ATTRIBUTE_NAME,
        'warning',
      ),
    );
  }
}

export function checkBuiltinTypeForms(sf: SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  const declared = declaredTypeNames(sf);
  const visit = (node: Node): void => {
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
            (node.typeArguments![0] as LiteralTypeNode).literal,
            name,
          );
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(sf);
}

export function isUntypedBuiltin(type: TypeNode | undefined, sf: SourceFile): boolean {
  if (type === undefined || !isBuiltinType(type, declaredTypeNames(sf))) return false;
  const name = builtinNameOf(type);
  return (
    name !== undefined &&
    attributeArgumentsOf(type).value === undefined &&
    !Object.hasOwn(WGSL_BUILTIN_TYPES, name)
  );
}
