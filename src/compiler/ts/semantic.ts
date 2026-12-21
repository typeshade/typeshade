import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  ArrayLiteralExpression,
  AsteriskToken,
  CallExpression,
  Identifier,
  ModuleBlock,
  Node,
  SignatureDeclaration,
  SourceFile,
  SpreadElement,
  TemplateExpression,
  VariableStatement,
} from 'typescript/ast';
import {
  canHaveModifiers,
  findAncestor,
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isAwaitExpression,
  isBinaryExpression,
  isCallExpression,
  isCaseClause,
  isClassLikeDeclaration,
  isConditionalExpression,
  isDecorator,
  isDoStatement,
  isElementAccessExpression,
  isExpressionStatement,
  isForInStatement,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isHeritageClause,
  isIdentifier,
  isIfStatement,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNewExpression,
  isNonNullExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isSatisfiesExpression,
  isSourceFile,
  isSpreadElement,
  isStringLiteral,
  isStringLiteralLikeNode,
  isSwitchStatement,
  isTaggedTemplateExpression,
  isTemplateExpression,
  isThrowStatement,
  isTryStatement,
  isTypeNode,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableStatement,
  isWhileStatement,
  isYieldExpression,
} from 'typescript/ast/is';
import { STAGE_CALLEES, looseStageCallOf } from './stage-call.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { ATTRIBUTE_NAMES, checkDeclarationDecorators } from './builtin-check.js';
import { strictModeBinding } from './semantic/strict-mode.js';
import { TS_CODES, type TsCode } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import { isEnableDirective } from './enables.js';
import {
  namespaceMemberName,
  refusedInNamespace,
  refuseNamespaceStatement,
  statementRefusal,
} from './namespaces.js';
import { mixinAppliedBy } from './mixins.js';
import { foreignNameRemedy } from './foreign-names.js';
import {
  LIBRARY_TYPE_NAMES,
  undeclaredGenericBase,
  undeclaredTypeName,
  unknownTypeSentence,
} from './type-map.js';
import { declaredValueNamesOf, namesInScope } from './unknown-names.js';
import { declarationOf } from './lower/closures.js';
import { newRefusal } from './lower/new-target.js';
import { unknownIdentifierSentence, unknownValueSentence } from './unknown-sentences.js';
import { unknownFunctionSentence } from './unknown-sentences.js';
import { internalOpOf } from './internal-ops.js';
import { ARRAY_CONSTRUCTORS, arrayReadAsConstructor } from './lower/array-constructor/form.js';
import { builtinValueNames } from './builtin-names.js';
import { isCodeSignature } from './syntax/code-signature.js';

function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
  markRefused(sourceFile, node);
}

function markRefused(sourceFile: SourceFile, node: Node): void {
  const refused = REFUSED.get(sourceFile) ?? new Set<Node>();
  refused.add(node);
  REFUSED.set(sourceFile, refused);
}

export function isConsoleArgument(node: Node): boolean {
  const call = node.parent;
  return (
    call !== undefined &&
    isCallExpression(call) &&
    call.arguments.some((a) => a === node) &&
    isPropertyAccessExpression(call.expression) &&
    isIdentifier(call.expression.expression) &&
    call.expression.expression.text === 'console'
  );
}

function consoleRemedy(node: TemplateExpression, sourceFile: SourceFile): string {
  const parts: string[] = [];
  const text = (t: string): void => {
    if (t.trim() !== '') parts.push(JSON.stringify(t.trim()));
  };
  text(node.head.text);
  for (const span of node.templateSpans) {
    parts.push(span.expression.getText(sourceFile));
    text(span.literal.text);
  }
  return parts.join(', ');
}

function dynamicImportOf(
  node: Node,
): { call: CallExpression; at: Node; specifier: string } | undefined {
  if (isCallExpression(node) && node.expression.kind === SyntaxKind.ImportKeyword) {
    const arg = node.arguments[0];
    return arg !== undefined && isStringLiteralLikeNode(arg)
      ? { call: node, at: arg, specifier: arg.text }
      : { call: node, at: node, specifier: './file.shade.ts' };
  }
  const call = node.parent;
  if (
    isIdentifier(node) &&
    node.text === 'require' &&
    call !== undefined &&
    isCallExpression(call) &&
    call.expression === node
  ) {
    const arg = call.arguments[0];
    if (arg !== undefined && isStringLiteralLikeNode(arg)) {
      return { call, at: node, specifier: arg.text };
    }
  }
  return undefined;
}

function visit(node: Node, sourceFile: SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  if (isModuleBlock(node)) {
    for (const stmt of node.statements) {
      if (!refusedInNamespace(stmt)) visit(stmt, sourceFile, diagnostics);
    }
    return;
  }
  const strict = strictModeBinding(node);
  if (strict !== undefined) {
    diagnostics.push(
      makeDiagnostic(sourceFile, strict.name, strict.message, TS_CODES.RESERVED_NAME),
    );
  }
  const imported = dynamicImportOf(node);
  if (imported !== undefined) {
    push(
      diagnostics,
      sourceFile,
      imported.at,
      `A shader module is imported by an import declaration at the top of the file: ` +
        `import { name } from "${imported.specifier}".`,
      TS_CODES.IMPORT,
    );
    markRefused(sourceFile, imported.call);
  }
  if (isNewExpression(node)) {
    const refused = newRefusal(node, sourceFile);
    if (refused !== undefined) push(diagnostics, sourceFile, node, refused.message, refused.code);
  }
  const unknownType = undeclaredTypeName(node, sourceFile);
  if (unknownType !== undefined) {
    const sentence = unknownTypeSentence(unknownType.text, namesInScope(node, 'type'));
    push(diagnostics, sourceFile, unknownType, sentence, TS_CODES.UNKNOWN_TYPE);
  }
  if (isAwaitExpression(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      'await is host control flow. Shader functions are synchronous.',
      TS_CODES.HOST_STMT,
    );
  }
  if (isYieldExpression(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      'yield is not valid in a TypeShade function.',
      TS_CODES.HOST_STMT,
    );
  }
  if (node.parent === sourceFile && !isVariableStatement(node) && refusedBySemantics(node)) {
    return;
  }
  if (isForInStatement(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      "for-in enumerates a JS object's keys, which a shader value does not have. Iterate an " +
        'array with `for (const x of xs)`, or count with `for (let i = 0; i < n; i++)`.',
      TS_CODES.HOST_STMT,
    );
  }
  if (isTryStatement(node) || isThrowStatement(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      'try/catch/throw are JS exceptions. TypeShade has no exception path.',
      TS_CODES.HOST_STMT,
    );
  }
  if (isTaggedTemplateExpression(node) || isTemplateExpression(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      isTemplateExpression(node) && isConsoleArgument(node)
        ? `A template with a value in it builds text at run time, which a shader has no string ` +
            `for. Pass the text and the value as two arguments: console.log(${consoleRemedy(node, sourceFile)}).`
        : 'Template strings are JS. TypeShade has no string type.',
      TS_CODES.HOST_STMT,
    );
  }
  if (isSpreadElement(node) && isArrayLiteralExpression(node.parent)) {
    if (!isAssignedPattern(node.parent)) refuseListSpread(node, sourceFile, diagnostics);
  } else if (isSpreadElement(node)) {
    push(diagnostics, sourceFile, node, 'Spread is a JS runtime operation.', TS_CODES.HOST_STMT);
  }
  const asyncOrGenerator = asyncOrGeneratorRefusal(node);
  if (asyncOrGenerator !== undefined) {
    push(diagnostics, sourceFile, node, asyncOrGenerator.message, asyncOrGenerator.code);
  }
  if (isVariableStatement(node) && isVarStatement(node) && node.parent !== sourceFile) {
    if (isModuleBlock(node.parent)) {
      const prefix = namespacePrefix(node.parent);
      if (prefix !== undefined) refuseNamespaceStatement(node, prefix, sourceFile, diagnostics);
      return;
    } else {
      push(
        diagnostics,
        sourceFile,
        node,
        '`var` is not allowed. Use `let` (mutable) or `const` (immutable).',
        TS_CODES.HOST_STMT,
      );
    }
  }
  if (holdsItsMistake(node)) return;
  node.forEachChild((child) => visit(child, sourceFile, diagnostics));
}

export function isVarStatement(node: VariableStatement): boolean {
  return (node.declarationList.flags & (NodeFlags.Let | NodeFlags.Const)) === 0;
}

function namespacePrefix(block: ModuleBlock): string | undefined {
  let prefix: string | undefined;
  for (let at: Node = block.parent; !isSourceFile(at); at = at.parent) {
    if (isModuleBlock(at)) continue;
    if (!isModuleDeclaration(at) || !isIdentifier(at.name)) return undefined;
    if (at.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword)) return undefined;
    prefix = prefix === undefined ? at.name.text : namespaceMemberName(at.name.text, prefix);
  }
  return prefix;
}

function holdsItsMistake(node: Node): boolean {
  return (
    isThrowStatement(node) ||
    isAwaitExpression(node) ||
    isYieldExpression(node) ||
    isTemplateExpression(node) ||
    isTaggedTemplateExpression(node) ||
    isSpreadElement(node) ||
    (isFunctionLike(node) && refusedBySemantics(node)) ||
    (isMethodDeclaration(node) &&
      isObjectLiteralExpression(node.parent) &&
      isAsyncOrGenerator(node))
  );
}

function isAssignedPattern(node: ArrayLiteralExpression): boolean {
  let at: Node = node;
  while (
    isParenthesizedExpression(at.parent) ||
    isArrayLiteralExpression(at.parent) ||
    isSpreadElement(at.parent) ||
    isObjectLiteralExpression(at.parent) ||
    (isPropertyAssignment(at.parent) && at.parent.initializer === at)
  ) {
    at = at.parent;
  }
  const holder = at.parent;
  return (
    (isBinaryExpression(holder) &&
      holder.left === at &&
      holder.operatorToken.kind === SyntaxKind.EqualsToken) ||
    ((isForOfStatement(holder) || isForInStatement(holder)) && holder.initializer === at)
  );
}

export function isAsyncOrGenerator(node: SignatureDeclaration): boolean {
  return (
    (node as { asteriskToken?: AsteriskToken }).asteriskToken !== undefined ||
    (canHaveModifiers(node) &&
      (node.getModifiers()?.some((m) => m.kind === SyntaxKind.AsyncKeyword) ?? false))
  );
}

function asyncOrGeneratorRefusal(node: Node): { message: string; code: TsCode } | undefined {
  if (!isCodeSignature(node) || !isAsyncOrGenerator(node)) return undefined;
  if (isFunctionDeclaration(node)) {
    return { message: asyncOrGeneratorMessage(node, node.name?.text), code: TS_CODES.HOST_STMT };
  }
  const member = isMethodDeclaration(node)
    ? node
    : isPropertyDeclaration(node.parent) && node.parent.initializer === node
      ? node.parent
      : undefined;
  if (member !== undefined) {
    if (!isClassLikeDeclaration(member.parent)) return undefined;
    const written = member.name.getText();
    const owner = member.parent.name?.text ?? mixinAppliedBy(member.parent, node.getSourceFile());
    return {
      message: asyncOrGeneratorMessage(node, owner === undefined ? written : `${owner}.${written}`),
      code: TS_CODES.CLASS_MEMBER,
    };
  }
  if (!isArrowFunction(node) && !isFunctionExpression(node)) return undefined;
  const named =
    (isFunctionExpression(node) ? node.name?.text : undefined) ??
    (isVariableDeclaration(node.parent) &&
    node.parent.initializer === node &&
    isIdentifier(node.parent.name)
      ? node.parent.name.text
      : undefined);
  return { message: asyncOrGeneratorMessage(node, named), code: TS_CODES.FUNCTION_SHAPE };
}

function asyncOrGeneratorMessage(node: SignatureDeclaration, name: string | undefined): string {
  const shown = name === undefined ? 'This function' : `"${name}"`;
  const isGenerator = (node as { asteriskToken?: AsteriskToken }).asteriskToken !== undefined;
  const isAsync =
    canHaveModifiers(node) &&
    (node.getModifiers()?.some((m) => m.kind === SyntaxKind.AsyncKeyword) ?? false);
  const removed = [
    ...(isAsync ? ['"async"'] : []),
    ...(isGenerator ? ['the "*"'] : []),
    ...(isAsync && !isGenerator ? ['each "await"'] : []),
  ];
  const wrapped = wrappedReturn(node);
  if (wrapped === null) removed.push('its return type');
  const steps = [
    `Remove ${removed.slice(0, -1).join(', ')}${removed.length > 1 ? ' and ' : ''}${removed.at(-1)!}`,
    ...(typeof wrapped === 'string' ? [`write its return type as ${wrapped}`] : []),
    ...(isGenerator ? ['return one value'] : []),
  ];
  const remedy =
    steps.length === 1
      ? steps[0]!
      : steps.length === 2 && removed.length === 1
        ? `${steps[0]!} and ${steps[1]!}`
        : `${steps.slice(0, -1).join(', ')}, and ${steps.at(-1)!}`;
  const reason = isAsync ? 'there is no event loop to wait on' : 'nothing suspends it at a "yield"';
  const what = isAsync ? (isGenerator ? 'an async generator' : 'async') : 'a generator';
  return `${shown} is ${what}, and a shader function runs to completion in one call: ${reason}. ${remedy}.`;
}

const RETURN_WRAPPERS: ReadonlySet<string> = new Set([
  'Promise',
  'PromiseLike',
  'Generator',
  'Iterator',
  'Iterable',
  'IterableIterator',
  'AsyncGenerator',
  'AsyncIterator',
  'AsyncIterable',
  'AsyncIterableIterator',
]);

function wrappedReturn(node: SignatureDeclaration): string | null | undefined {
  const type = node.type;
  if (type === undefined || !isTypeReferenceNode(type) || !isIdentifier(type.typeName)) {
    return undefined;
  }
  if (!RETURN_WRAPPERS.has(type.typeName.text)) return undefined;
  return type.typeArguments?.[0]?.getText() ?? null;
}

const REFUSED = new WeakMap<SourceFile, Set<Node>>();

export function refusedBySemantics(node: Node): boolean {
  return REFUSED.get(node.getSourceFile())?.has(node) ?? false;
}

export function refusalWithin(node: Node): boolean {
  for (const refused of REFUSED.get(node.getSourceFile()) ?? []) {
    if (isVariableStatement(refused)) continue;
    if (refused.pos >= node.pos && refused.end <= node.end) return true;
  }
  return false;
}

export function refusedWhole(sourceFile: SourceFile): Node[] {
  return [...(REFUSED.get(sourceFile) ?? [])].filter(
    (node) => holdsItsMistake(node) || (node.parent === sourceFile && !isVariableStatement(node)),
  );
}

export function refusedVars(sourceFile: SourceFile): VariableStatement[] {
  return [...(REFUSED.get(sourceFile) ?? [])].filter(isVariableStatement);
}

export function carryRefusals(
  from: SourceFile,
  to: SourceFile,
  map: (start: number, end: number) => { readonly start: number; readonly end: number } | undefined,
): void {
  for (const node of REFUSED.get(from) ?? []) {
    const at = map(node.getStart(from), node.getEnd());
    if (at === undefined) continue;
    let found: Node | undefined;
    const find = (n: Node): void => {
      if (found !== undefined || n.getStart(to) > at.start || n.getEnd() < at.end) return;
      if (n.kind === node.kind && n.getStart(to) === at.start && n.getEnd() === at.end) found = n;
      else n.forEachChild(find);
    };
    to.forEachChild(find);
    if (found !== undefined) markRefused(to, found);
  }
}

interface ListSpread {
  readonly diagnostics: TsCompilerDiagnostic[];
  said: TsCompilerDiagnostic;
  named: string | undefined;
  asked: boolean;
}

const LIST_SPREADS = new WeakMap<SourceFile, Map<SpreadElement, ListSpread>>();

function refuseListSpread(
  spread: SpreadElement,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  push(diagnostics, sourceFile, spread, listSpreadMessage(spread, undefined), TS_CODES.HOST_STMT);
  const spreads = LIST_SPREADS.get(sourceFile) ?? new Map<SpreadElement, ListSpread>();
  spreads.set(spread, { diagnostics, said: diagnostics.at(-1)!, named: undefined, asked: false });
  LIST_SPREADS.set(sourceFile, spreads);
}

function listSpreadMessage(spread: SpreadElement, elements: string | undefined): string {
  const written = `"...${spread.expression.getText()}"`;
  return elements === undefined
    ? `${written} spreads into a list, which a shader array does not do: write the elements ` +
        `one by one.`
    : `${written} spreads a list into a list, which a shader array does not do: write its ` +
        `elements, ${elements}.`;
}

export function nameListSpread(
  spread: SpreadElement,
  elements: string | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const said = LIST_SPREADS.get(sourceFile)?.get(spread);
  if (said === undefined) {
    diagnostics.push(
      makeDiagnostic(sourceFile, spread, listSpreadMessage(spread, elements), TS_CODES.HOST_STMT),
    );
    return;
  }
  const named = !said.asked || said.named === elements ? elements : undefined;
  said.asked = true;
  if (named === said.named) return;
  said.named = named;
  const at = said.diagnostics.indexOf(said.said);
  said.said = makeDiagnostic(
    sourceFile,
    spread,
    listSpreadMessage(spread, named),
    TS_CODES.HOST_STMT,
  );
  if (at >= 0) said.diagnostics[at] = said.said;
}

const ALLOWED_TOP = new Set([
  SyntaxKind.FunctionDeclaration,
  SyntaxKind.ImportDeclaration,
  SyntaxKind.ExportDeclaration,
  SyntaxKind.ExportAssignment,
  SyntaxKind.TypeAliasDeclaration,
  SyntaxKind.InterfaceDeclaration,
  SyntaxKind.ClassDeclaration,
  SyntaxKind.EnumDeclaration,
  SyntaxKind.ModuleDeclaration,
  SyntaxKind.ExpressionStatement,
]);

const TOP_LEVEL_HOLDS =
  'a shader file declares functions, classes, types, enums, namespaces, constants, module ' +
  'variables and resources';

export function analyzeSemantics(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  checkDeclarationDecorators(diagnostics, sourceFile);
  for (const stmt of sourceFile.statements) {
    if (isExpressionStatement(stmt)) {
      const e = stmt.expression;
      if (isStringLiteral(e) && (e.text === 'use typeshade' || e.text === 'use strict')) continue;
      if (isEnableDirective(stmt)) continue;
      if (looseStageCallOf(stmt) !== undefined) continue;
      push(
        diagnostics,
        sourceFile,
        stmt,
        'Top-level expressions are not a TypeShade program. Put work inside a function.',
        TS_CODES.TOP_LEVEL,
      );
      continue;
    }
    if (isVariableStatement(stmt)) {
      const isConst = (stmt.declarationList.flags & NodeFlags.Const) !== 0;
      const isLet = (stmt.declarationList.flags & NodeFlags.Let) !== 0;
      if (!isLet && !isConst) {
        push(
          diagnostics,
          sourceFile,
          stmt,
          'Top-level var is not allowed. Use `let` for a per-invocation variable or `const` ' +
            'for a module constant.',
          TS_CODES.TOP_LEVEL,
        );
      }
      continue;
    }
    if (!ALLOWED_TOP.has(stmt.kind)) {
      const said = statementRefusal(stmt, sourceFile, 'at the top level', TOP_LEVEL_HOLDS);
      push(diagnostics, sourceFile, stmt, said, TS_CODES.TOP_LEVEL);
    }
  }
  for (const stmt of sourceFile.statements) {
    if (ALLOWED_TOP.has(stmt.kind) || isVariableStatement(stmt)) {
      visit(stmt, sourceFile, diagnostics);
    }
  }
}

export const LIBRARY_VALUES: ReadonlySet<string> = new Set([
  ...ATTRIBUTE_NAMES,
  ...STAGE_CALLEES,
  ...ARRAY_CONSTRUCTORS,
  'discard',
  'Symbol',
  'uniform',
  'storage',
]);

export const isLibraryValueName = (name: string): boolean =>
  LIBRARY_VALUES.has(name) || builtinValueNames().includes(name);

const NOT_READ: ReadonlySet<string> = new Set(['_', 'undefined', 'arguments']);

function assignedRoot(id: Identifier): boolean {
  let at: Node = id;
  while (
    (isPropertyAccessExpression(at.parent) || isElementAccessExpression(at.parent)) &&
    at.parent.expression === at
  ) {
    at = at.parent;
  }
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const p = at.parent;
  if (isPrefixUnaryExpression(p) || isPostfixUnaryExpression(p)) {
    return p.operator === SyntaxKind.PlusPlusToken || p.operator === SyntaxKind.MinusMinusToken;
  }
  return (
    isBinaryExpression(p) &&
    p.left === at &&
    p.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    p.operatorToken.kind <= SyntaxKind.LastAssignment
  );
}

function useOf(id: Identifier): 'value' | 'callee' | 'assigned' | undefined {
  const p = id.parent;
  if (isCallExpression(p) && p.expression === id) return 'callee';
  if (isPropertyAccessExpression(p)) {
    return p.expression === id ? (assignedRoot(id) ? 'assigned' : 'value') : undefined;
  }
  if (isElementAccessExpression(p)) {
    return p.expression === id && assignedRoot(id) ? 'assigned' : 'value';
  }
  if (
    isBinaryExpression(p) ||
    isPrefixUnaryExpression(p) ||
    isPostfixUnaryExpression(p) ||
    isParenthesizedExpression(p)
  ) {
    return assignedRoot(id) ? 'assigned' : 'value';
  }
  if (isVariableDeclaration(p) || isPropertyAssignment(p) || isPropertyDeclaration(p)) {
    return p.initializer === id ? 'value' : undefined;
  }
  if (isCallExpression(p) || isNewExpression(p)) {
    return p.arguments?.includes(id) === true ? 'value' : undefined;
  }
  if (
    isReturnStatement(p) ||
    isConditionalExpression(p) ||
    isArrayLiteralExpression(p) ||
    isIfStatement(p) ||
    isWhileStatement(p) ||
    isDoStatement(p) ||
    isSwitchStatement(p) ||
    isCaseClause(p) ||
    isForOfStatement(p) ||
    isAsExpression(p) ||
    isSatisfiesExpression(p) ||
    isNonNullExpression(p) ||
    isExpressionStatement(p) ||
    (isArrowFunction(p) && p.body === id)
  ) {
    return isForOfStatement(p) && p.initializer === id ? undefined : 'value';
  }
  return undefined;
}

function undeclaredValueReport(
  id: Identifier,
  use: 'value' | 'callee' | 'assigned',
): { readonly message: string; readonly code: TsCode } | undefined {
  const message =
    use === 'callee'
      ? unknownFunctionSentence(id)
      : use === 'assigned'
        ? unknownIdentifierSentence(id, `Cannot assign to unknown name "${id.text}".`)
        : unknownValueSentence(id);
  if (message === undefined) return undefined;
  return { message, code: use === 'callee' ? TS_CODES.UNKNOWN_FN : TS_CODES.UNKNOWN_NAME };
}

export function foreignNameReport(
  id: Identifier,
): { readonly message: string; readonly code: TsCode } | undefined {
  if (foreignNameRemedy(id.text) === undefined || findAncestor(id, isDecorator)) {
    return undefined;
  }
  const reference = id.parent;
  if (isTypeReferenceNode(reference) && reference.typeName === id) {
    const file = id.getSourceFile();
    return (undeclaredTypeName(reference, file) ?? undeclaredGenericBase(reference, file)) === id
      ? {
          message: unknownTypeSentence(id.text, namesInScope(id, 'type')),
          code: TS_CODES.UNKNOWN_TYPE,
        }
      : undefined;
  }
  const use = declarationOf(id) === undefined ? useOf(id) : undefined;
  return use === undefined ? undefined : undeclaredValueReport(id, use);
}

export function reportUndeclaredValues(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const declared = declaredValueNamesOf(sourceFile);
  const errors = diagnostics.filter(
    (d) => d.category === 'error' && d.fileName === sourceFile.fileName,
  );
  const covered = (node: Node): boolean => {
    const start = node.getStart(sourceFile);
    const end = node.getEnd();
    return errors.some((d) => d.start <= start && d.start + d.length >= end);
  };
  const check = (id: Identifier): void => {
    const name = id.text;
    if (declared.has(name) || NOT_READ.has(name) || arrayReadAsConstructor(id)) return;
    if (isLibraryValueName(name) && !LIBRARY_TYPE_NAMES.has(name)) return;
    if (internalOpOf(name) !== undefined) return;
    const use = useOf(id);
    if (use === undefined || covered(id)) return;
    const report = undeclaredValueReport(id, use);
    if (report !== undefined) push(diagnostics, sourceFile, id, report.message, report.code);
  };
  const walk = (node: Node, inBody: boolean): void => {
    if (isDecorator(node) || isTypeNode(node) || isHeritageClause(node)) return;
    if (isNewExpression(node)) {
      for (const arg of node.arguments ?? []) walk(arg, inBody);
      return;
    }
    if (inBody && isIdentifier(node)) {
      check(node);
      return;
    }
    if (isFunctionLike(node)) {
      const body = (node as { readonly body?: Node }).body;
      if (body !== undefined) walk(body, true);
      return;
    }
    if (isPropertyDeclaration(node) && node.initializer !== undefined) {
      if (!node.modifiers?.some((m) => m.kind === SyntaxKind.StaticKeyword)) {
        walk(node.initializer, true);
      }
      return;
    }
    node.forEachChild((child) => walk(child, inBody));
  };
  walk(sourceFile, false);
}
