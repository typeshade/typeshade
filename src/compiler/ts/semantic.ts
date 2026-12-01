import ts from 'typescript';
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

function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
  markRefused(sourceFile, node);
}

function markRefused(sourceFile: ts.SourceFile, node: ts.Node): void {
  const refused = REFUSED.get(sourceFile) ?? new Set<ts.Node>();
  refused.add(node);
  REFUSED.set(sourceFile, refused);
}

export function isConsoleArgument(node: ts.Node): boolean {
  const call = node.parent;
  return (
    call !== undefined &&
    ts.isCallExpression(call) &&
    call.arguments.some((a) => a === node) &&
    ts.isPropertyAccessExpression(call.expression) &&
    ts.isIdentifier(call.expression.expression) &&
    call.expression.expression.text === 'console'
  );
}

function consoleRemedy(node: ts.TemplateExpression, sourceFile: ts.SourceFile): string {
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
  node: ts.Node,
): { call: ts.CallExpression; at: ts.Node; specifier: string } | undefined {
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const arg = node.arguments[0];
    return arg !== undefined && ts.isStringLiteralLike(arg)
      ? { call: node, at: arg, specifier: arg.text }
      : { call: node, at: node, specifier: './file.shade.ts' };
  }
  const call = node.parent;
  if (
    ts.isIdentifier(node) &&
    node.text === 'require' &&
    call !== undefined &&
    ts.isCallExpression(call) &&
    call.expression === node
  ) {
    const arg = call.arguments[0];
    if (arg !== undefined && ts.isStringLiteralLike(arg)) {
      return { call, at: node, specifier: arg.text };
    }
  }
  return undefined;
}

function visit(
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (ts.isModuleBlock(node)) {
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
  if (ts.isNewExpression(node)) {
    const refused = newRefusal(node, sourceFile);
    if (refused !== undefined) push(diagnostics, sourceFile, node, refused.message, refused.code);
  }
  const unknownType = undeclaredTypeName(node, sourceFile);
  if (unknownType !== undefined) {
    const sentence = unknownTypeSentence(unknownType.text, namesInScope(node, 'type'));
    push(diagnostics, sourceFile, unknownType, sentence, TS_CODES.UNKNOWN_TYPE);
  }
  if (ts.isAwaitExpression(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      'await is host control flow. Shader functions are synchronous.',
      TS_CODES.HOST_STMT,
    );
  }
  if (ts.isYieldExpression(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      'yield is not valid in a TypeShade function.',
      TS_CODES.HOST_STMT,
    );
  }
  if (node.parent === sourceFile && !ts.isVariableStatement(node) && refusedBySemantics(node)) {
    return;
  }
  if (ts.isForInStatement(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      "for-in enumerates a JS object's keys, which a shader value does not have. Iterate an " +
        'array with `for (const x of xs)`, or count with `for (let i = 0; i < n; i++)`.',
      TS_CODES.HOST_STMT,
    );
  }
  if (ts.isTryStatement(node) || ts.isThrowStatement(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      'try/catch/throw are JS exceptions. TypeShade has no exception path.',
      TS_CODES.HOST_STMT,
    );
  }
  if (ts.isTaggedTemplateExpression(node) || ts.isTemplateExpression(node)) {
    push(
      diagnostics,
      sourceFile,
      node,
      ts.isTemplateExpression(node) && isConsoleArgument(node)
        ? `A template with a value in it builds text at run time, which a shader has no string ` +
            `for. Pass the text and the value as two arguments: console.log(${consoleRemedy(node, sourceFile)}).`
        : 'Template strings are JS. TypeShade has no string type.',
      TS_CODES.HOST_STMT,
    );
  }
  if (ts.isSpreadElement(node) && ts.isArrayLiteralExpression(node.parent)) {
    if (!isAssignedPattern(node.parent)) refuseListSpread(node, sourceFile, diagnostics);
  } else if (ts.isSpreadElement(node)) {
    push(diagnostics, sourceFile, node, 'Spread is a JS runtime operation.', TS_CODES.HOST_STMT);
  }
  const asyncOrGenerator = asyncOrGeneratorRefusal(node);
  if (asyncOrGenerator !== undefined) {
    push(diagnostics, sourceFile, node, asyncOrGenerator.message, asyncOrGenerator.code);
  }
  if (ts.isVariableStatement(node) && isVarStatement(node) && node.parent !== sourceFile) {
    if (ts.isModuleBlock(node.parent)) {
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
  ts.forEachChild(node, (child) => visit(child, sourceFile, diagnostics));
}

export { STRICT_MODE_NAMES } from './semantic/strict-mode.js';

export function isVarStatement(node: ts.VariableStatement): boolean {
  return (node.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0;
}

function namespacePrefix(block: ts.ModuleBlock): string | undefined {
  let prefix: string | undefined;
  for (let at: ts.Node = block.parent; !ts.isSourceFile(at); at = at.parent) {
    if (ts.isModuleBlock(at)) continue;
    if (!ts.isModuleDeclaration(at) || !ts.isIdentifier(at.name)) return undefined;
    if (at.modifiers?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) return undefined;
    prefix = prefix === undefined ? at.name.text : namespaceMemberName(at.name.text, prefix);
  }
  return prefix;
}

function holdsItsMistake(node: ts.Node): boolean {
  return (
    ts.isThrowStatement(node) ||
    ts.isAwaitExpression(node) ||
    ts.isYieldExpression(node) ||
    ts.isTemplateExpression(node) ||
    ts.isTaggedTemplateExpression(node) ||
    ts.isSpreadElement(node) ||
    (ts.isFunctionLike(node) && refusedBySemantics(node)) ||
    (ts.isMethodDeclaration(node) &&
      ts.isObjectLiteralExpression(node.parent) &&
      isAsyncOrGenerator(node))
  );
}

function isAssignedPattern(node: ts.ArrayLiteralExpression): boolean {
  let at: ts.Node = node;
  while (
    ts.isParenthesizedExpression(at.parent) ||
    ts.isArrayLiteralExpression(at.parent) ||
    ts.isSpreadElement(at.parent) ||
    ts.isObjectLiteralExpression(at.parent) ||
    (ts.isPropertyAssignment(at.parent) && at.parent.initializer === at)
  ) {
    at = at.parent;
  }
  const holder = at.parent;
  return (
    (ts.isBinaryExpression(holder) &&
      holder.left === at &&
      holder.operatorToken.kind === ts.SyntaxKind.EqualsToken) ||
    ((ts.isForOfStatement(holder) || ts.isForInStatement(holder)) && holder.initializer === at)
  );
}

export function isAsyncOrGenerator(node: ts.SignatureDeclaration): boolean {
  return (
    (node as { asteriskToken?: ts.AsteriskToken }).asteriskToken !== undefined ||
    (ts.canHaveModifiers(node) &&
      (ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ?? false))
  );
}

function asyncOrGeneratorRefusal(node: ts.Node): { message: string; code: TsCode } | undefined {
  if (!ts.isFunctionLike(node) || !isAsyncOrGenerator(node)) return undefined;
  if (ts.isFunctionDeclaration(node)) {
    return { message: asyncOrGeneratorMessage(node, node.name?.text), code: TS_CODES.HOST_STMT };
  }
  const member = ts.isMethodDeclaration(node)
    ? node
    : ts.isPropertyDeclaration(node.parent) && node.parent.initializer === node
      ? node.parent
      : undefined;
  if (member !== undefined) {
    if (!ts.isClassLike(member.parent)) return undefined;
    const written = member.name.getText();
    const owner = member.parent.name?.text ?? mixinAppliedBy(member.parent, node.getSourceFile());
    return {
      message: asyncOrGeneratorMessage(node, owner === undefined ? written : `${owner}.${written}`),
      code: TS_CODES.CLASS_MEMBER,
    };
  }
  if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) return undefined;
  const named =
    node.name?.text ??
    (ts.isVariableDeclaration(node.parent) &&
    node.parent.initializer === node &&
    ts.isIdentifier(node.parent.name)
      ? node.parent.name.text
      : undefined);
  return { message: asyncOrGeneratorMessage(node, named), code: TS_CODES.FUNCTION_SHAPE };
}

function asyncOrGeneratorMessage(node: ts.SignatureDeclaration, name: string | undefined): string {
  const shown = name === undefined ? 'This function' : `"${name}"`;
  const isGenerator = (node as { asteriskToken?: ts.AsteriskToken }).asteriskToken !== undefined;
  const isAsync =
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ?? false);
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

function wrappedReturn(node: ts.SignatureDeclaration): string | null | undefined {
  const type = node.type;
  if (type === undefined || !ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) {
    return undefined;
  }
  if (!RETURN_WRAPPERS.has(type.typeName.text)) return undefined;
  return type.typeArguments?.[0]?.getText() ?? null;
}

const REFUSED = new WeakMap<ts.SourceFile, Set<ts.Node>>();

export function refusedBySemantics(node: ts.Node): boolean {
  return REFUSED.get(node.getSourceFile())?.has(node) ?? false;
}

export function refusalWithin(node: ts.Node): boolean {
  for (const refused of REFUSED.get(node.getSourceFile()) ?? []) {
    if (ts.isVariableStatement(refused)) continue;
    if (refused.pos >= node.pos && refused.end <= node.end) return true;
  }
  return false;
}

export function refusedWhole(sourceFile: ts.SourceFile): ts.Node[] {
  return [...(REFUSED.get(sourceFile) ?? [])].filter(
    (node) =>
      holdsItsMistake(node) || (node.parent === sourceFile && !ts.isVariableStatement(node)),
  );
}

export function refusedVars(sourceFile: ts.SourceFile): ts.VariableStatement[] {
  return [...(REFUSED.get(sourceFile) ?? [])].filter(ts.isVariableStatement);
}

export function carryRefusals(
  from: ts.SourceFile,
  to: ts.SourceFile,
  map: (start: number, end: number) => { readonly start: number; readonly end: number } | undefined,
): void {
  for (const node of REFUSED.get(from) ?? []) {
    const at = map(node.getStart(from), node.getEnd());
    if (at === undefined) continue;
    let found: ts.Node | undefined;
    const find = (n: ts.Node): void => {
      if (found !== undefined || n.getStart(to) > at.start || n.getEnd() < at.end) return;
      if (n.kind === node.kind && n.getStart(to) === at.start && n.getEnd() === at.end) found = n;
      else ts.forEachChild(n, find);
    };
    ts.forEachChild(to, find);
    if (found !== undefined) markRefused(to, found);
  }
}

interface ListSpread {
  readonly diagnostics: TsCompilerDiagnostic[];
  said: TsCompilerDiagnostic;
  named: string | undefined;
  asked: boolean;
}

const LIST_SPREADS = new WeakMap<ts.SourceFile, Map<ts.SpreadElement, ListSpread>>();

function refuseListSpread(
  spread: ts.SpreadElement,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  push(diagnostics, sourceFile, spread, listSpreadMessage(spread, undefined), TS_CODES.HOST_STMT);
  const spreads = LIST_SPREADS.get(sourceFile) ?? new Map<ts.SpreadElement, ListSpread>();
  spreads.set(spread, { diagnostics, said: diagnostics.at(-1)!, named: undefined, asked: false });
  LIST_SPREADS.set(sourceFile, spreads);
}

function listSpreadMessage(spread: ts.SpreadElement, elements: string | undefined): string {
  const written = `"...${spread.expression.getText()}"`;
  return elements === undefined
    ? `${written} spreads into a list, which a shader array does not do: write the elements ` +
        `one by one.`
    : `${written} spreads a list into a list, which a shader array does not do: write its ` +
        `elements, ${elements}.`;
}

export function nameListSpread(
  spread: ts.SpreadElement,
  elements: string | undefined,
  sourceFile: ts.SourceFile,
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
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.ImportDeclaration,
  ts.SyntaxKind.ExportDeclaration,
  ts.SyntaxKind.ExportAssignment,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.EnumDeclaration,
  ts.SyntaxKind.ModuleDeclaration,
  ts.SyntaxKind.ExpressionStatement,
]);

const TOP_LEVEL_HOLDS =
  'a shader file declares functions, classes, types, enums, namespaces, constants, module ' +
  'variables and resources';

export function analyzeSemantics(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  checkDeclarationDecorators(diagnostics, sourceFile);
  for (const stmt of sourceFile.statements) {
    if (ts.isExpressionStatement(stmt)) {
      const e = stmt.expression;
      if (ts.isStringLiteral(e) && (e.text === 'use typeshade' || e.text === 'use strict'))
        continue;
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
    if (ts.isVariableStatement(stmt)) {
      const isConst = (stmt.declarationList.flags & ts.NodeFlags.Const) !== 0;
      const isLet = (stmt.declarationList.flags & ts.NodeFlags.Let) !== 0;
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
    if (ALLOWED_TOP.has(stmt.kind) || ts.isVariableStatement(stmt)) {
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

function assignedRoot(id: ts.Identifier): boolean {
  let at: ts.Node = id;
  while (
    (ts.isPropertyAccessExpression(at.parent) || ts.isElementAccessExpression(at.parent)) &&
    at.parent.expression === at
  ) {
    at = at.parent;
  }
  while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const p = at.parent;
  if (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) {
    return (
      p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken
    );
  }
  return (
    ts.isBinaryExpression(p) &&
    p.left === at &&
    p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    p.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  );
}

function useOf(id: ts.Identifier): 'value' | 'callee' | 'assigned' | undefined {
  const p = id.parent;
  if (ts.isCallExpression(p) && p.expression === id) return 'callee';
  if (ts.isPropertyAccessExpression(p)) {
    return p.expression === id ? (assignedRoot(id) ? 'assigned' : 'value') : undefined;
  }
  if (ts.isElementAccessExpression(p)) {
    return p.expression === id && assignedRoot(id) ? 'assigned' : 'value';
  }
  if (
    ts.isBinaryExpression(p) ||
    ts.isPrefixUnaryExpression(p) ||
    ts.isPostfixUnaryExpression(p) ||
    ts.isParenthesizedExpression(p)
  ) {
    return assignedRoot(id) ? 'assigned' : 'value';
  }
  if (ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p)) {
    return p.initializer === id ? 'value' : undefined;
  }
  if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
    return p.arguments?.includes(id) === true ? 'value' : undefined;
  }
  if (
    ts.isReturnStatement(p) ||
    ts.isConditionalExpression(p) ||
    ts.isArrayLiteralExpression(p) ||
    ts.isIfStatement(p) ||
    ts.isWhileStatement(p) ||
    ts.isDoStatement(p) ||
    ts.isSwitchStatement(p) ||
    ts.isCaseClause(p) ||
    ts.isForOfStatement(p) ||
    ts.isAsExpression(p) ||
    ts.isSatisfiesExpression(p) ||
    ts.isNonNullExpression(p) ||
    ts.isExpressionStatement(p) ||
    (ts.isArrowFunction(p) && p.body === id)
  ) {
    return ts.isForOfStatement(p) && p.initializer === id ? undefined : 'value';
  }
  return undefined;
}

function undeclaredValueReport(
  id: ts.Identifier,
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
  id: ts.Identifier,
): { readonly message: string; readonly code: TsCode } | undefined {
  if (foreignNameRemedy(id.text) === undefined || ts.findAncestor(id, ts.isDecorator)) {
    return undefined;
  }
  const reference = id.parent;
  if (ts.isTypeReferenceNode(reference) && reference.typeName === id) {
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
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const declared = declaredValueNamesOf(sourceFile);
  const errors = diagnostics.filter(
    (d) => d.category === 'error' && d.fileName === sourceFile.fileName,
  );
  const covered = (node: ts.Node): boolean => {
    const start = node.getStart(sourceFile);
    const end = node.getEnd();
    return errors.some((d) => d.start <= start && d.start + d.length >= end);
  };
  const check = (id: ts.Identifier): void => {
    const name = id.text;
    if (declared.has(name) || NOT_READ.has(name) || arrayReadAsConstructor(id)) return;
    if (isLibraryValueName(name) && !LIBRARY_TYPE_NAMES.has(name)) return;
    if (internalOpOf(name) !== undefined) return;
    const use = useOf(id);
    if (use === undefined || covered(id)) return;
    const report = undeclaredValueReport(id, use);
    if (report !== undefined) push(diagnostics, sourceFile, id, report.message, report.code);
  };
  const walk = (node: ts.Node, inBody: boolean): void => {
    if (ts.isDecorator(node) || ts.isTypeNode(node) || ts.isHeritageClause(node)) return;
    if (ts.isNewExpression(node)) {
      for (const arg of node.arguments ?? []) walk(arg, inBody);
      return;
    }
    if (inBody && ts.isIdentifier(node)) {
      check(node);
      return;
    }
    if (ts.isFunctionLike(node)) {
      const body = (node as { readonly body?: ts.Node }).body;
      if (body !== undefined) walk(body, true);
      return;
    }
    if (ts.isPropertyDeclaration(node) && node.initializer !== undefined) {
      if (!node.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) {
        walk(node.initializer, true);
      }
      return;
    }
    ts.forEachChild(node, (child) => walk(child, inBody));
  };
  walk(sourceFile, false);
}
