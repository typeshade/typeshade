import ts from 'typescript';
import { WGSL_BUILTIN_NAMES } from './ambient.js';
import { isBuiltinTypeLiteral } from '../compiler/ts/attribute-types.js';
import { isGpuBrandedType } from './diagnostics.js';
import { isAmbientSwizzleHelper } from './swizzle.js';
import { nodeAtPosition } from './positions.js';
import type { TypeshadeCompletionItem, TypeshadeCompletionKind } from './types.js';
import { slotAt } from './completions/slot-at.js';
import {
  attributeDetails,
  builtinValueDetails,
  completionDetails,
  type CompletionDetails,
  type CompletionPlace,
} from './completions/builtin-details.js';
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
  | { readonly kind: 'string'; readonly literal: ts.LiteralLikeNode }
  | { readonly kind: 'code'; readonly slot: ts.Node };

function contextAt(sourceFile: ts.SourceFile, offset: number): CompletionContext {
  const slot = slotAt(sourceFile, offset);
  if (isInCommentAt(sourceFile.text, triviaStartAt(slot, sourceFile, offset), offset)) {
    return { kind: 'comment' };
  }
  const start = slot.getStart(sourceFile);
  if (
    (ts.isStringLiteralLike(slot) ||
      ts.isTemplateLiteralToken(slot) ||
      ts.isRegularExpressionLiteral(slot)) &&
    start < offset
  ) {
    const inside = offset < slot.getEnd() || slot.isUnterminated === true;
    if (inside) return { kind: 'string', literal: slot };
  }
  return { kind: 'code', slot };
}

export function getCompletions(
  languageService: ts.LanguageService,
  sourceFile: ts.SourceFile,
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
    const place = placeAt(languageService, uri, offset, false);
    for (const snippet of VEC_SNIPPETS) {
      const details = place === undefined ? {} : completionDetails(place, snippet.label);
      merged.set(snippet.label, vecSnippetItem(snippet, details));
    }
  }
  return [...merged.values()];
}

function receiverAt(sourceFile: ts.SourceFile, offset: number): ts.Expression | undefined {
  let receiver: ts.Expression | undefined;
  const visit = (node: ts.Node): void => {
    if (node.getFullStart() > offset || node.getEnd() < offset) return;
    if (ts.isPropertyAccessExpression(node) && node.expression.getEnd() < offset) {
      receiver = node.expression;
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return receiver;
}

function isTypePosition(sourceFile: ts.SourceFile, offset: number): boolean {
  for (let n: ts.Node | undefined = slotAt(sourceFile, offset); n !== undefined; n = n.parent) {
    if (ts.isTypeNode(n)) return true;
    if (ts.isStatement(n) || ts.isSourceFile(n)) return false;
  }
  return false;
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

function placeAt(
  languageService: ts.LanguageService,
  uri: string,
  offset: number,
  isMember: boolean,
): CompletionPlace | undefined {
  const program = languageService.getProgram();
  const sourceFile = program?.getSourceFile(uri);
  if (program === undefined || sourceFile === undefined) return undefined;
  return {
    checker: program.getTypeChecker(),
    sourceFile,
    receiver: isMember ? receiverAt(sourceFile, offset) : undefined,
    typePosition: isTypePosition(sourceFile, offset),
  };
}

function tsCompletions(
  languageService: ts.LanguageService,
  uri: string,
  offset: number,
): TypeshadeCompletionItem[] {
  const result = languageService.getCompletionsAtPosition(uri, offset, {});
  if (!result) return [];
  const place = placeAt(languageService, uri, offset, result.isMemberCompletion);
  const vector =
    place?.receiver !== undefined &&
    isGpuBrandedType(place.checker.getTypeAtLocation(place.receiver));
  return result.entries
    .filter((entry) => !vector || !SWIZZLE.test(entry.name) || LISTED_SWIZZLES.has(entry.name))
    .filter(
      (entry) =>
        place === undefined || !isAmbientSwizzleHelper(place.checker, place.sourceFile, entry.name),
    )
    .map((entry) => ({
      label: entry.name,
      kind: kindOfTsCompletion(entry.kind),
      sortText: entry.sortText,
      ...(place === undefined ? {} : completionDetails(place, entry.name)),
    }));
}

function decoratorsOf(node: ts.Node): readonly ts.Decorator[] {
  if (ts.canHaveDecorators(node)) return ts.getDecorators(node) ?? [];
  const modifiers = (node as { modifiers?: readonly ts.ModifierLike[] }).modifiers ?? [];
  return modifiers.filter(ts.isDecorator);
}

function enclosingStage(
  sourceFile: ts.SourceFile,
  offset: number,
): 'vertex' | 'fragment' | 'compute' | undefined {
  let node: ts.Node | undefined = nodeAtPosition(sourceFile, offset);
  while (node !== undefined && !ts.isParameter(node)) node = node.parent;
  const fn = node?.parent;
  if (fn === undefined || !ts.isFunctionDeclaration(fn)) return undefined;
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
    ...(ts.getLeadingCommentRanges(text, triviaStart) ?? []),
    ...(ts.getTrailingCommentRanges(text, triviaStart) ?? []),
  ];
  return ranges.some((r) => {
    if (pos <= r.pos) return false;
    if (r.kind === ts.SyntaxKind.SingleLineCommentTrivia) return pos <= r.end;
    const closed = text.startsWith('*/', r.end - 2);
    return closed ? pos < r.end : pos <= r.end;
  });
}

function triviaStartAt(slot: ts.Node, sourceFile: ts.SourceFile, pos: number): number {
  let start = slot.getFullStart();
  let node = slot;
  for (;;) {
    let holder: ts.Node | undefined;
    for (const child of node.getChildren(sourceFile)) {
      if (ts.isJSDoc(child)) continue;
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

function attributeItem(name: string): TypeshadeCompletionItem {
  return { label: `@${name}`, kind: 'attribute', ...attributeDetails(name) };
}

function builtinItem(name: string): TypeshadeCompletionItem {
  return { label: name, kind: 'builtin', ...builtinValueDetails(name) };
}

function vecSnippetItem(
  snippet: {
    readonly label: string;
    readonly insertText: string;
  },
  details: CompletionDetails,
): TypeshadeCompletionItem {
  return {
    label: snippet.label,
    kind: 'snippet',
    ...details,
    insertText: snippet.insertText,
    insertTextFormat: 'snippet',
  };
}

function isBuiltinIdLiteral(literal: ts.Node): boolean {
  if (isBuiltinTypeLiteral(literal)) return true;
  const call = literal.parent;
  return (
    ts.isStringLiteralLike(literal) &&
    call !== undefined &&
    ts.isCallExpression(call) &&
    ts.isIdentifier(call.expression) &&
    call.expression.text === 'builtin' &&
    call.arguments[0] === literal
  );
}

function isAttributeSlot(slot: ts.Node): boolean {
  if (ts.isDecorator(slot)) return true;
  if (!ts.isIdentifier(slot)) return false;
  const parent = slot.parent;
  if (ts.isDecorator(parent) && parent.expression === slot) return true;
  return ts.isCallExpression(parent) && parent.expression === slot && ts.isDecorator(parent.parent);
}

function isExpressionSlot(slot: ts.Node): boolean {
  if (ts.isLiteralExpression(slot) || ts.isTemplateLiteralToken(slot)) return false;
  if (ts.isClassLike(slot) || ts.isInterfaceDeclaration(slot) || ts.isTypeLiteralNode(slot))
    return false;
  for (let n: ts.Node | undefined = slot; n !== undefined && !ts.isSourceFile(n); n = n.parent) {
    if (ts.isTypeNode(n) || ts.isDecorator(n)) return false;
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return false;
    if (ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) return false;
  }
  if (ts.isIdentifier(slot) && slot.parent !== undefined) {
    const parent = slot.parent;
    if (ts.isPropertyAccessExpression(parent) && parent.name === slot) return false;
    if (ts.getNameOfDeclaration(parent as ts.Declaration) === slot) return false;
  }
  return true;
}
