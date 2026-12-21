import type { Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isDecorator,
  isFunctionDeclaration,
  isIdentifier,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import type { LanguageService } from 'typescript/sync';
import type { CompileTsSourceResult } from '../compiler/ts/source-file.js';
import { WGSL_BUILTIN_NAMES } from './ambient.js';
import { TYPE_DOCS } from './docs.js';
import { stageOf } from './navigation/entry-stage.js';
import { isBuiltinTypeLiteral } from '../compiler/ts/attribute-types.js';
import { offsetAt, positionAt } from './positions.js';
import type {
  TypeshadeRange,
  TypeshadeSemanticToken,
  TypeshadeSemanticTokenModifier,
  TypeshadeSemanticTokenType,
} from './types.js';

const SEMANTIC_TYPE_BY_TOKEN_TYPE: readonly TypeshadeSemanticTokenType[] = [
  'struct', // class
  'type', // enum
  'struct', // interface
  'type', // namespace
  'type', // typeParameter
  'type', // type
  'parameter', // parameter
  'variable', // variable
  'variable', // enumMember
  'property', // property
  'function', // function
  'property', // member
];

const TOKEN_TYPE_SHIFT = 8;
const TOKEN_MODIFIER_MASK = (1 << TOKEN_TYPE_SHIFT) - 1;

const DECLARATION_BIT = 1 << 0;
const READONLY_BIT = 1 << 3;
const DEFAULT_LIBRARY_BIT = 1 << 4;

function decodeModifiers(bits: number): TypeshadeSemanticTokenModifier[] {
  const modifiers: TypeshadeSemanticTokenModifier[] = [];
  if (bits & DECLARATION_BIT) modifiers.push('declaration');
  if (bits & READONLY_BIT) modifiers.push('readonly');
  if (bits & DEFAULT_LIBRARY_BIT) modifiers.push('defaultLibrary');
  return modifiers;
}

const SYNTACTIC_TYPE_MAP: Readonly<Partial<Record<number, TypeshadeSemanticTokenType>>> = {
  [ts.ClassificationType.keyword]: 'keyword',
  [ts.ClassificationType.numericLiteral]: 'number',
  [ts.ClassificationType.bigintLiteral]: 'number',
  [ts.ClassificationType.operator]: 'operator',
  [ts.ClassificationType.stringLiteral]: 'string',
};

interface RawToken {
  readonly start: number;
  readonly length: number;
  readonly type: TypeshadeSemanticTokenType;
  readonly modifiers: readonly TypeshadeSemanticTokenModifier[];
}

interface Overlay {
  readonly decoratorStarts: ReadonlySet<number>;
  readonly entryNameStarts: ReadonlySet<number>;
  readonly builtinTokens: readonly RawToken[];
  readonly builtinStringStarts: ReadonlySet<number>;
}

function collectOverlay(sourceFile: SourceFile): Overlay {
  const decoratorStarts = new Set<number>();
  const entryNameStarts = new Set<number>();
  const builtinTokens: RawToken[] = [];
  const builtinStringStarts = new Set<number>();

  const visit = (node: Node): void => {
    if (isDecorator(node)) {
      const expr = isCallExpression(node.expression) ? node.expression.expression : node.expression;
      if (isIdentifier(expr)) decoratorStarts.add(expr.getStart());
      if (isCallExpression(node.expression) && isIdentifier(node.expression.expression)) {
        const callee = node.expression.expression;
        const arg = node.expression.arguments[0];
        if (
          callee.text === 'builtin' &&
          arg !== undefined &&
          isStringLiteralLikeNode(arg) &&
          WGSL_BUILTIN_NAMES.includes(arg.text)
        ) {
          builtinStringStarts.add(arg.getStart());
          builtinTokens.push({
            start: arg.getStart() + 1,
            length: arg.text.length,
            type: 'builtin',
            modifiers: [],
          });
        }
      }
    } else if (isFunctionDeclaration(node) && node.name && stageOf(node, sourceFile)) {
      entryNameStarts.add(node.name.getStart());
    } else if (isBuiltinTypeLiteral(node) && WGSL_BUILTIN_NAMES.includes(node.text)) {
      builtinStringStarts.add(node.getStart());
      builtinTokens.push({
        start: node.getStart() + 1,
        length: node.text.length,
        type: 'builtin',
        modifiers: [],
      });
    }
    node.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  return { decoratorStarts, entryNameStarts, builtinTokens, builtinStringStarts };
}

export function getSemanticTokens(
  languageService: LanguageService,
  sourceFile: SourceFile,
  uri: string,
  analysis: CompileTsSourceResult,
  range?: TypeshadeRange,
): TypeshadeSemanticToken[] {
  const lo = range ? offsetAt(sourceFile.text, range.start) : 0;
  const hi = range ? offsetAt(sourceFile.text, range.end) : sourceFile.text.length;
  const span: ts.TextSpan = { start: lo, length: hi - lo };
  const overlay = collectOverlay(sourceFile);
  const bindingNames = new Set(analysis.bindings.map((b) => b.name));

  const tokens: RawToken[] = [];

  const syntactic = languageService.getEncodedSyntacticClassifications(uri, span);
  for (let i = 0; i < syntactic.spans.length; i += 3) {
    const start = syntactic.spans[i]!;
    const length = syntactic.spans[i + 1]!;
    const kind = syntactic.spans[i + 2]!;
    if (kind === ts.ClassificationType.stringLiteral && overlay.builtinStringStarts.has(start)) {
      continue;
    }
    const type = SYNTACTIC_TYPE_MAP[kind];
    if (type !== undefined) tokens.push({ start, length, type, modifiers: [] });
  }

  const semantic = languageService.getEncodedSemanticClassifications(
    uri,
    span,
    ts.SemanticClassificationFormat.TwentyTwenty,
  );
  for (let i = 0; i < semantic.spans.length; i += 3) {
    const start = semantic.spans[i]!;
    const length = semantic.spans[i + 1]!;
    const encoded = semantic.spans[i + 2]!;
    const tokenType = (encoded >> TOKEN_TYPE_SHIFT) - 1;
    const baseType = SEMANTIC_TYPE_BY_TOKEN_TYPE[tokenType];
    if (baseType === undefined) continue;

    if (overlay.decoratorStarts.has(start)) {
      tokens.push({ start, length, type: 'decorator', modifiers: [] });
      continue;
    }

    const modifiers = decodeModifiers(encoded & TOKEN_MODIFIER_MASK);
    const text = sourceFile.text.slice(start, start + length);
    const gpu = (baseType === 'type' || baseType === 'struct') && TYPE_DOCS[text] !== undefined;
    if (gpu) modifiers.push('gpu');
    if (baseType === 'function' && overlay.entryNameStarts.has(start)) modifiers.push('entry');
    const type = gpu
      ? 'type'
      : baseType === 'variable' && bindingNames.has(text)
        ? 'resource'
        : baseType;
    tokens.push({ start, length, type, modifiers });
  }

  for (const token of overlay.builtinTokens) {
    if (token.start >= lo && token.start + token.length <= hi) tokens.push(token);
  }

  tokens.sort((a, b) => a.start - b.start);
  return tokens.map((t) => {
    const pos = positionAt(sourceFile.text, t.start);
    return {
      line: pos.line,
      character: pos.character,
      length: t.length,
      type: t.type,
      modifiers: t.modifiers,
    };
  });
}
