import { SyntaxKind } from 'typescript/ast';
import type {
  Declaration,
  Decorator,
  Expression,
  LiteralLikeNode,
  ModifierLike,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  canHaveDecorators,
  isCallExpression,
  isClassLikeDeclaration,
  isDecorator,
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isJSDoc,
  isLiteralExpression,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isRegularExpressionLiteral,
  isSourceFile,
  isStringLiteralLikeNode,
  isTemplateLiteralToken,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeNode,
} from 'typescript/ast/is';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import { getLeadingCommentRanges, getTrailingCommentRanges } from 'typescript/ast/scanner';
import type { LanguageService } from 'typescript/sync';
import { WGSL_BUILTIN_NAMES } from './ambient.js';
import { isBuiltinTypeLiteral } from '../compiler/ts/attribute-types.js';
import { isGpuBrandedType } from './diagnostics.js';
import { ATTRIBUTE_DOCS, BUILTIN_DOCS } from './docs.js';
import { nodeAtPosition } from './positions.js';
import type { TypeshadeCompletionItem, TypeshadeCompletionKind } from './types.js';
import { slotAt } from './completions/slot-at.js';
import { DECORATOR_NAMES } from './completions/decorator-names.js';

const BUILTINS_BY_STAGE: Readonly<Record<'vertex' | 'fragment' | 'compute', readonly string[]>> = {
  vertex: ['vertex_index', 'instance_index'],
  fragment: [
    'position',
    'front_facing',
    'sample_index',
    'sample_mask',
    'primitive_index',
    'subgroup_invocation_id',
    'subgroup_size',
  ],
  compute: [
    'local_invocation_id',
    'local_invocation_index',
    'global_invocation_id',
    'workgroup_id',
    'num_workgroups',
    'subgroup_invocation_id',
    'subgroup_size',
    'subgroup_id',
    'num_subgroups',
  ],
};

type CompletionContext =
  | { readonly kind: 'comment' }
  | { readonly kind: 'string'; readonly literal: LiteralLikeNode }
  | { readonly kind: 'code'; readonly slot: Node };

function contextAt(sourceFile: SourceFile, offset: number): CompletionContext {
  const slot = slotAt(sourceFile, offset);
  if (isInCommentAt(sourceFile.text, triviaStartAt(slot, sourceFile, offset), offset)) {
    return { kind: 'comment' };
  }
  const start = slot.getStart(sourceFile);
  if (
    (isStringLiteralLikeNode(slot) ||
      isTemplateLiteralToken(slot) ||
      isRegularExpressionLiteral(slot)) &&
    start < offset
  ) {
    const inside = offset < slot.getEnd() || slot.isUnterminated === true;
    if (inside) return { kind: 'string', literal: slot };
  }
  return { kind: 'code', slot };
}

export function getCompletions(
  languageService: LanguageService,
  sourceFile: SourceFile,
  uri: string,
  offset: number,
): readonly TypeshadeCompletionItem[] {
  const context = contextAt(sourceFile, offset);

  if (context.kind === 'comment') return tsCompletions(languageService, uri, offset);

  if (context.kind === 'string') {
    if (!isBuiltinIdLiteral(context.literal)) return [];
    const stage = enclosingStage(sourceFile, offset);
    const allowed = stage ? BUILTINS_BY_STAGE[stage] : WGSL_BUILTIN_NAMES;
    const prefix = sourceFile.text.slice(context.literal.getStart(sourceFile) + 1, offset);
    return allowed.filter((name) => name.startsWith(prefix)).map(builtinItem);
  }

  if (isAttributeSlot(context.slot)) return DECORATOR_NAMES.map(attributeItem);

  const merged = new Map<string, TypeshadeCompletionItem>();
  for (const item of tsCompletions(languageService, uri, offset)) merged.set(item.label, item);
  if (isExpressionSlot(context.slot)) {
    for (const snippet of VEC_SNIPPETS) merged.set(snippet.label, vecSnippetItem(snippet));
  }
  return [...merged.values()];
}

function completesVectorMembers(
  languageService: LanguageService,
  uri: string,
  offset: number,
): boolean {
  const program = languageService.getProgram();
  const sourceFile = program?.getSourceFile(uri);
  if (program === undefined || sourceFile === undefined) return false;
  let receiver: Expression | undefined;
  const visit = (node: Node): void => {
    if (node.getFullStart() > offset || node.getEnd() < offset) return;
    if (isPropertyAccessExpression(node) && node.expression.getEnd() < offset) {
      receiver = node.expression;
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return (
    receiver !== undefined && isGpuBrandedType(program.getTypeChecker().getTypeAtLocation(receiver))
  );
}

function kindOfTsCompletion(kind: ts.ScriptElementKind): TypeshadeCompletionKind {
  const k = kind as string;
  if (k === 'keyword') return 'keyword';
  if (k === 'method' || k.includes('function')) return 'function';
  if (k === 'class' || k === 'interface' || k === 'type' || k === 'alias' || k === 'enum')
    return 'type';
  if (k === 'property') return 'field';
  return 'variable';
}

const LISTED_SWIZZLES: ReadonlySet<string> = new Set([
  'x',
  'y',
  'z',
  'w',
  'r',
  'g',
  'b',
  'a',
  'xy',
  'xyz',
  'xyzw',
  'rg',
  'rgb',
  'rgba',
]);
const SWIZZLE = /^(?:[xyzw]{1,4}|[rgba]{1,4})$/;

function tsCompletions(
  languageService: LanguageService,
  uri: string,
  offset: number,
): TypeshadeCompletionItem[] {
  const result = languageService.getCompletionsAtPosition(uri, offset, {});
  if (!result) return [];
  const vector = result.isMemberCompletion && completesVectorMembers(languageService, uri, offset);
  return result.entries
    .filter((entry) => !vector || !SWIZZLE.test(entry.name) || LISTED_SWIZZLES.has(entry.name))
    .map((entry) => ({
      label: entry.name,
      kind: kindOfTsCompletion(entry.kind),
      sortText: entry.sortText,
    }));
}

function decoratorsOf(node: Node): readonly Decorator[] {
  if (canHaveDecorators(node)) return node.modifiers?.filter(isDecorator) ?? [];
  const modifiers = (node as { modifiers?: readonly ModifierLike[] }).modifiers ?? [];
  return modifiers.filter(isDecorator);
}

function enclosingStage(
  sourceFile: SourceFile,
  offset: number,
): 'vertex' | 'fragment' | 'compute' | undefined {
  let node: Node | undefined = nodeAtPosition(sourceFile, offset);
  while (node !== undefined && !isParameterDeclaration(node)) node = node.parent;
  const fn = node?.parent;
  if (fn === undefined || !isFunctionDeclaration(fn)) return undefined;
  for (const d of decoratorsOf(fn)) {
    const text = d.getText(sourceFile);
    if (/^@vertex\b/.test(text)) return 'vertex';
    if (/^@fragment\b/.test(text)) return 'fragment';
    if (/^@compute\b/.test(text)) return 'compute';
  }
  return undefined;
}

function isInCommentAt(text: string, triviaStart: number, pos: number): boolean {
  const ranges = [
    ...(getLeadingCommentRanges(text, triviaStart) ?? []),
    ...(getTrailingCommentRanges(text, triviaStart) ?? []),
  ];
  return ranges.some((r) => {
    if (pos <= r.pos) return false;
    if (r.kind === SyntaxKind.SingleLineCommentTrivia) return pos <= r.end;
    const closed = text.startsWith('*/', r.end - 2);
    return closed ? pos < r.end : pos <= r.end;
  });
}

function triviaStartAt(slot: Node, sourceFile: SourceFile, pos: number): number {
  let start = slot.getFullStart();
  let node = slot;
  for (;;) {
    let holder: Node | undefined;
    for (const child of node.getChildren(sourceFile)) {
      if (isJSDoc(child)) continue;
      if (child.getEnd() <= pos) start = child.getEnd();
      else if (child.getFullStart() <= pos) {
        holder = child;
        break;
      }
    }
    if (holder === undefined) return start;
    node = holder;
  }
}

const VEC_SNIPPETS: readonly { readonly label: string; readonly insertText: string }[] = [
  { label: 'vec2', insertText: 'vec2(${1:x}, ${2:y})' },
  { label: 'vec3', insertText: 'vec3(${1:x}, ${2:y}, ${3:z})' },
  { label: 'vec4', insertText: 'vec4(${1:x}, ${2:y}, ${3:z}, ${4:w})' },
];

function documentationOf(text: string | undefined): { readonly documentation?: string } {
  return text === undefined ? {} : { documentation: text };
}

function attributeItem(name: string): TypeshadeCompletionItem {
  return {
    label: `@${name}`,
    kind: 'attribute',
    detail: `TypeShade attribute`,
    ...documentationOf(ATTRIBUTE_DOCS[name]),
  };
}

function builtinItem(name: string): TypeshadeCompletionItem {
  return {
    label: name,
    kind: 'builtin',
    detail: 'WGSL builtin',
    ...documentationOf(BUILTIN_DOCS[name]),
  };
}

function vecSnippetItem(snippet: {
  readonly label: string;
  readonly insertText: string;
}): TypeshadeCompletionItem {
  return {
    label: snippet.label,
    kind: 'snippet',
    detail: `Construct a ${snippet.label} value`,
    insertText: snippet.insertText,
    insertTextFormat: 'snippet',
  };
}

function isBuiltinIdLiteral(literal: Node): boolean {
  if (isBuiltinTypeLiteral(literal)) return true;
  const call = literal.parent;
  return (
    isStringLiteralLikeNode(literal) &&
    call !== undefined &&
    isCallExpression(call) &&
    isIdentifier(call.expression) &&
    call.expression.text === 'builtin' &&
    call.arguments[0] === literal
  );
}

function isAttributeSlot(slot: Node): boolean {
  if (isDecorator(slot)) return true;
  if (!isIdentifier(slot)) return false;
  const parent = slot.parent;
  if (isDecorator(parent) && parent.expression === slot) return true;
  return isCallExpression(parent) && parent.expression === slot && isDecorator(parent.parent);
}

function isExpressionSlot(slot: Node): boolean {
  if (isLiteralExpression(slot) || isTemplateLiteralToken(slot)) return false;
  if (isClassLikeDeclaration(slot) || isInterfaceDeclaration(slot) || isTypeLiteralNode(slot))
    return false;
  for (let n: Node | undefined = slot; n !== undefined && !isSourceFile(n); n = n.parent) {
    if (isTypeNode(n) || isDecorator(n)) return false;
    if (isImportDeclaration(n) || isExportDeclaration(n)) return false;
    if (isTypeAliasDeclaration(n) || isInterfaceDeclaration(n)) return false;
  }
  if (isIdentifier(slot) && slot.parent !== undefined) {
    const parent = slot.parent;
    if (isPropertyAccessExpression(parent) && parent.name === slot) return false;
    if (getNameOfDeclaration(parent as Declaration) === slot) return false;
  }
  return true;
}
