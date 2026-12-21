// Implements: Rule 1.8, Rule 6.7, Rule 8.1 (docs/language-design.md; traced in reqs/).
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  Block,
  CallExpression,
  Decorator,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  Node,
  ObjectLiteralElementLike,
  SourceFile,
  Statement,
  TextRange,
  VariableDeclaration,
  VariableStatement,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBlock,
  isCallExpression,
  isClassDeclaration,
  isDecorator,
  isExportAssignment,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isImportDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNamespaceImport,
  isObjectLiteralExpression,
  isSourceFile,
  isStringLiteral,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import {
  createBlock,
  createFunctionDeclaration,
  createReturnStatement,
} from 'typescript/ast/factory';
import { withSourceRange } from './synthesized-range.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export const STAGE_CALLEES = ['vertex', 'fragment', 'compute', 'workgroup_size'] as const;
export type StageCallee = (typeof STAGE_CALLEES)[number];

export const declaresEntry = (callee: StageCallee): boolean => callee !== 'workgroup_size';

export interface StageCall {
  readonly callee: StageCallee;
  readonly call: CallExpression;
  readonly statement: VariableStatement;
  readonly declaration: VariableDeclaration & { readonly name: Identifier };
  readonly fn: FunctionExpression | ArrowFunction;
  readonly size?: Expression | undefined;
  readonly options?: Expression | undefined;
  readonly exported: boolean;
}

const isCallee = (name: string): name is StageCallee =>
  (STAGE_CALLEES as readonly string[]).includes(name);

function fileDeclares(name: Identifier): boolean {
  const declares = (stmt: Statement): boolean => {
    if (isFunctionDeclaration(stmt) || isClassDeclaration(stmt))
      return stmt.name?.text === name.text;
    if (isVariableStatement(stmt))
      return stmt.declarationList.declarations.some(
        (d) => isIdentifier(d.name) && d.name.text === name.text && d.initializer !== name.parent,
      );
    if (isImportDeclaration(stmt)) {
      const clause = stmt.importClause;
      const named = clause?.namedBindings;
      return (
        clause?.name?.text === name.text ||
        (named !== undefined &&
          (isNamespaceImport(named)
            ? named.name.text === name.text
            : named.elements.some((e) => e.name.text === name.text)))
      );
    }
    return false;
  };
  for (let at: Node | undefined = name.parent; at !== undefined; at = at.parent) {
    if ((isSourceFile(at) || isModuleBlock(at)) && at.statements.some(declares)) return true;
  }
  return false;
}

function partsOf(expr: Expression):
  | {
      callee: StageCallee;
      call: CallExpression;
      fn: FunctionExpression | ArrowFunction;
      size?: Expression | undefined;
      options?: Expression | undefined;
    }
  | undefined {
  if (!isCallExpression(expr) || !isIdentifier(expr.expression)) return undefined;
  const callee = expr.expression.text;
  if (!isCallee(callee) || fileDeclares(expr.expression)) return undefined;
  const sized = callee === 'compute' || callee === 'workgroup_size';
  const at = sized ? 1 : 0;
  const fn = expr.arguments[at];
  if (fn === undefined || !(isFunctionExpression(fn) || isArrowFunction(fn))) return undefined;
  return {
    callee,
    call: expr,
    fn,
    size: sized ? expr.arguments[0] : undefined,
    options: expr.arguments[at + 1],
  };
}

export function isStageCall(expr: Expression): boolean {
  return partsOf(expr) !== undefined;
}

export function stageCallOf(stmt: Statement): StageCall | undefined {
  if (!isVariableStatement(stmt)) return undefined;
  const list = stmt.declarationList;
  if ((list.flags & NodeFlags.Const) === 0 || list.declarations.length !== 1) return undefined;
  const declaration = list.declarations[0]!;
  if (!isIdentifier(declaration.name) || declaration.initializer === undefined) return undefined;
  const parts = partsOf(declaration.initializer);
  if (parts === undefined) return undefined;
  const exported = stmt.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword) === true;
  return {
    ...parts,
    statement: stmt,
    declaration: declaration as StageCall['declaration'],
    exported,
  };
}

const declarations = new WeakMap<VariableStatement, FunctionDeclaration>();
const calls = new WeakMap<FunctionDeclaration, StageCall>();
const byFunction = new WeakMap<Node, FunctionDeclaration>();

function place<T extends Node>(node: T, range: TextRange, parent: Node): T {
  withSourceRange(node, range);
  (node as { parent: Node }).parent = parent;
  return node;
}

export function stageDeclarationOf(sc: StageCall): FunctionDeclaration {
  const known = declarations.get(sc.statement);
  if (known !== undefined) return known;
  const modifiers = sc.exported
    ? [
        place(
          ts.factory.createModifier(SyntaxKind.ExportKeyword),
          sc.statement.modifiers![0]!,
          sc.statement,
        ),
      ]
    : undefined;
  let body: Block;
  if (isBlock(sc.fn.body)) body = sc.fn.body;
  else {
    const expr = sc.fn.body;
    const ret = createReturnStatement(expr);
    body = createBlock([ret], true);
    place(ret, expr, body);
  }
  const decl = createFunctionDeclaration(
    modifiers,
    sc.fn.asteriskToken,
    sc.declaration.name,
    sc.fn.typeParameters,
    sc.fn.parameters,
    sc.fn.type,
    body,
  );
  place(decl, sc.statement, sc.statement.parent);
  if (!isBlock(sc.fn.body)) place(body, sc.fn.body, decl);
  declarations.set(sc.statement, decl);
  calls.set(decl, sc);
  byFunction.set(sc.fn, decl);
  return decl;
}

export function stageDeclarationOfFunction(fn: Node): FunctionDeclaration | undefined {
  return byFunction.get(fn);
}

export function stageCallOfDeclaration(decl: Node): StageCall | undefined {
  return isFunctionDeclaration(decl) ? calls.get(decl) : undefined;
}

function attributeOf(callee: StageCallee, size: Expression | undefined, sf: SourceFile) {
  return `@${callee}${size === undefined ? '' : `(${size.getText(sf)})`}`;
}

function optionsSentence(options: Expression, sf: SourceFile): string {
  const props = isObjectLiteralExpression(options) ? options.properties : [];
  const key = (p: ObjectLiteralElementLike): string | undefined =>
    p.name !== undefined && (isIdentifier(p.name) || isStringLiteral(p.name))
      ? p.name.text
      : undefined;
  const written = props.some((p) => key(p) === 'diagnostic')
    ? 'diagnostic: [...]'
    : (props[0] ?? options).getText(sf);
  return `. The attribute takes no options: delete "${written}"`;
}

function stageCallRefusal(
  call: {
    readonly callee: StageCallee;
    readonly size?: Expression | undefined;
    readonly options?: Expression | undefined;
  },
  name: string,
  exported: boolean,
  migrates: boolean,
  sf: SourceFile,
): string {
  const subject = call.callee === 'workgroup_size' ? `a kernel's size` : 'a stage';
  const written = `${attributeOf(call.callee, call.size, sf)} ${exported ? 'export ' : ''}function ${name}(…)`;
  return (
    `${subject} is an attribute on the function declaration: write "${written}"` +
    (migrates ? `, or run "tshc migrate"` : ` at the top of the file or of a namespace`) +
    ` (change 0130)` +
    (call.options === undefined ? '' : optionsSentence(call.options, sf))
  );
}

export const defaultEntryRefusal = (name: string | undefined): string =>
  `an entry takes its declaration's name; write "export function ${name ?? 'k'}"`;

export function stageCallRefusalAt(callee: Identifier, sf: SourceFile): string | undefined {
  const call = callee.parent;
  if (!isCallee(callee.text) || !isCallExpression(call) || call.expression !== callee)
    return undefined;
  const parts = partsOf(call);
  const sized = callee.text === 'compute' || callee.text === 'workgroup_size';
  const first = call.arguments[0];
  const size =
    parts?.size ??
    (sized && first !== undefined && isArrayLiteralExpression(first) ? first : undefined);
  const holder = call.parent;
  const own =
    parts !== undefined && isFunctionExpression(parts.fn) ? parts.fn.name?.text : undefined;
  const name =
    own ?? (isVariableDeclaration(holder) && isIdentifier(holder.name) ? holder.name.text : 'f');
  return stageCallRefusal(
    { callee: callee.text, size, options: parts?.options },
    name,
    true,
    false,
    sf,
  );
}

const stageAttribute = (d: Decorator): boolean => {
  const e = isCallExpression(d.expression) ? d.expression.expression : d.expression;
  return isIdentifier(e) && isCallee(e.text) && declaresEntry(e.text);
};

export function refuseStageCalls(sf: SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  const refuse = (at: Node, message: string): void =>
    void diagnostics.push(makeDiagnostic(sf, at, message, TS_CODES.ATTRIBUTE_NAME));
  const visit = (statements: readonly Statement[], top: boolean): void => {
    for (const stmt of statements) {
      if (isModuleDeclaration(stmt)) {
        let body = stmt.body;
        while (body !== undefined && isModuleDeclaration(body)) body = body.body;
        if (body !== undefined && isModuleBlock(body)) visit(body.statements, false);
        continue;
      }
      const sc = stageCallOf(stmt);
      if (sc !== undefined) {
        const name = sc.declaration.name.text;
        refuse(sc.call.expression, stageCallRefusal(sc, name, sc.exported, true, sf));
        continue;
      }
      if (isVariableStatement(stmt) && (stmt.declarationList.flags & NodeFlags.Const) !== 0) {
        for (const d of stmt.declarationList.declarations) {
          if (d.initializer === undefined || !isStageCall(d.initializer)) continue;
          const callee = (d.initializer as CallExpression).expression as Identifier;
          refuse(callee, stageCallRefusalAt(callee, sf)!);
        }
        continue;
      }
      const loose = top ? looseStageCallOf(stmt) : undefined;
      if (loose !== undefined) {
        refuse(loose, stageCallRefusalAt(loose, sf)!);
        continue;
      }
      if (
        isFunctionDeclaration(stmt) &&
        (stmt.modifiers?.filter(isDecorator).some(stageAttribute) ?? false)
      ) {
        const keyword = stmt.modifiers?.find((m) => m.kind === SyntaxKind.DefaultKeyword);
        if (keyword !== undefined) refuse(keyword, defaultEntryRefusal(stmt.name?.text));
      }
    }
  };
  visit(sf.statements, true);
}

export function looseStageCallOf(stmt: Statement): Identifier | undefined {
  const expr =
    isExpressionStatement(stmt) || (isExportAssignment(stmt) && stmt.isExportEquals !== true)
      ? stmt.expression
      : undefined;
  return expr !== undefined && partsOf(expr) !== undefined
    ? ((expr as CallExpression).expression as Identifier)
    : undefined;
}
