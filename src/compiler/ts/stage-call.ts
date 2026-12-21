// Implements: Rule 1.8, Rule 6.7, Rule 8.1 (docs/language-design.md; traced in reqs/).
import { ts } from './api/index.js';
import { TS_CODES } from './codes.js';
import { makeDiagnostic } from './diagnostic.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';

export const STAGE_CALLEES = ['vertex', 'fragment', 'compute', 'workgroup_size'] as const;
export type StageCallee = (typeof STAGE_CALLEES)[number];

export const declaresEntry = (callee: StageCallee): boolean => callee !== 'workgroup_size';

export interface StageCall {
  readonly callee: StageCallee;
  readonly call: ts.CallExpression;
  readonly statement: ts.VariableStatement;
  readonly declaration: ts.VariableDeclaration & { readonly name: ts.Identifier };
  readonly fn: ts.FunctionExpression | ts.ArrowFunction;
  readonly size?: ts.Expression | undefined;
  readonly options?: ts.Expression | undefined;
  readonly exported: boolean;
}

const isCallee = (name: string): name is StageCallee =>
  (STAGE_CALLEES as readonly string[]).includes(name);

function fileDeclares(name: ts.Identifier): boolean {
  const declares = (stmt: ts.Statement): boolean => {
    if (ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt))
      return stmt.name?.text === name.text;
    if (ts.isVariableStatement(stmt))
      return stmt.declarationList.declarations.some(
        (d) =>
          ts.isIdentifier(d.name) && d.name.text === name.text && d.initializer !== name.parent,
      );
    if (ts.isImportDeclaration(stmt)) {
      const clause = stmt.importClause;
      const named = clause?.namedBindings;
      return (
        clause?.name?.text === name.text ||
        (named !== undefined &&
          (ts.isNamespaceImport(named)
            ? named.name.text === name.text
            : named.elements.some((e) => e.name.text === name.text)))
      );
    }
    return false;
  };
  for (let at: ts.Node | undefined = name.parent; at !== undefined; at = at.parent) {
    if ((ts.isSourceFile(at) || ts.isModuleBlock(at)) && at.statements.some(declares)) return true;
  }
  return false;
}

function partsOf(expr: ts.Expression):
  | {
      callee: StageCallee;
      call: ts.CallExpression;
      fn: ts.FunctionExpression | ts.ArrowFunction;
      size?: ts.Expression | undefined;
      options?: ts.Expression | undefined;
    }
  | undefined {
  if (!ts.isCallExpression(expr) || !ts.isIdentifier(expr.expression)) return undefined;
  const callee = expr.expression.text;
  if (!isCallee(callee) || fileDeclares(expr.expression)) return undefined;
  const sized = callee === 'compute' || callee === 'workgroup_size';
  const at = sized ? 1 : 0;
  const fn = expr.arguments[at];
  if (fn === undefined || !(ts.isFunctionExpression(fn) || ts.isArrowFunction(fn)))
    return undefined;
  return {
    callee,
    call: expr,
    fn,
    size: sized ? expr.arguments[0] : undefined,
    options: expr.arguments[at + 1],
  };
}

export function isStageCall(expr: ts.Expression): boolean {
  return partsOf(expr) !== undefined;
}

export function stageCallOf(stmt: ts.Statement): StageCall | undefined {
  if (!ts.isVariableStatement(stmt)) return undefined;
  const list = stmt.declarationList;
  if ((list.flags & ts.NodeFlags.Const) === 0 || list.declarations.length !== 1) return undefined;
  const declaration = list.declarations[0]!;
  if (!ts.isIdentifier(declaration.name) || declaration.initializer === undefined) return undefined;
  const parts = partsOf(declaration.initializer);
  if (parts === undefined) return undefined;
  const exported = stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true;
  return {
    ...parts,
    statement: stmt,
    declaration: declaration as StageCall['declaration'],
    exported,
  };
}

const declarations = new WeakMap<ts.VariableStatement, ts.FunctionDeclaration>();
const calls = new WeakMap<ts.FunctionDeclaration, StageCall>();
const byFunction = new WeakMap<ts.Node, ts.FunctionDeclaration>();

function place<T extends ts.Node>(node: T, range: ts.TextRange, parent: ts.Node): T {
  ts.setTextRange(node, range);
  (node as { parent: ts.Node }).parent = parent;
  return node;
}

export function stageDeclarationOf(sc: StageCall): ts.FunctionDeclaration {
  const known = declarations.get(sc.statement);
  if (known !== undefined) return known;
  const f = ts.factory;
  const modifiers = sc.exported
    ? [
        place(
          f.createModifier(ts.SyntaxKind.ExportKeyword),
          sc.statement.modifiers![0]!,
          sc.statement,
        ),
      ]
    : undefined;
  let body: ts.Block;
  if (ts.isBlock(sc.fn.body)) body = sc.fn.body;
  else {
    const expr = sc.fn.body;
    const ret = f.createReturnStatement(expr);
    body = f.createBlock([ret], true);
    place(ret, expr, body);
  }
  const decl = f.createFunctionDeclaration(
    modifiers,
    sc.fn.asteriskToken,
    sc.declaration.name,
    sc.fn.typeParameters,
    sc.fn.parameters,
    sc.fn.type,
    body,
  );
  place(decl, sc.statement, sc.statement.parent);
  if (!ts.isBlock(sc.fn.body)) place(body, sc.fn.body, decl);
  declarations.set(sc.statement, decl);
  calls.set(decl, sc);
  byFunction.set(sc.fn, decl);
  return decl;
}

export function stageDeclarationOfFunction(fn: ts.Node): ts.FunctionDeclaration | undefined {
  return byFunction.get(fn);
}

export function stageCallOfDeclaration(decl: ts.Node): StageCall | undefined {
  return ts.isFunctionDeclaration(decl) ? calls.get(decl) : undefined;
}

function attributeOf(callee: StageCallee, size: ts.Expression | undefined, sf: ts.SourceFile) {
  return `@${callee}${size === undefined ? '' : `(${size.getText(sf)})`}`;
}

function optionsSentence(options: ts.Expression, sf: ts.SourceFile): string {
  const props = ts.isObjectLiteralExpression(options) ? options.properties : [];
  const key = (p: ts.ObjectLiteralElementLike): string | undefined =>
    p.name !== undefined && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))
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
    readonly size?: ts.Expression | undefined;
    readonly options?: ts.Expression | undefined;
  },
  name: string,
  exported: boolean,
  migrates: boolean,
  sf: ts.SourceFile,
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

export function stageCallRefusalAt(callee: ts.Identifier, sf: ts.SourceFile): string | undefined {
  const call = callee.parent;
  if (!isCallee(callee.text) || !ts.isCallExpression(call) || call.expression !== callee)
    return undefined;
  const parts = partsOf(call);
  const sized = callee.text === 'compute' || callee.text === 'workgroup_size';
  const first = call.arguments[0];
  const size =
    parts?.size ??
    (sized && first !== undefined && ts.isArrayLiteralExpression(first) ? first : undefined);
  const holder = call.parent;
  const own =
    parts !== undefined && ts.isFunctionExpression(parts.fn) ? parts.fn.name?.text : undefined;
  const name =
    own ??
    (ts.isVariableDeclaration(holder) && ts.isIdentifier(holder.name) ? holder.name.text : 'f');
  return stageCallRefusal(
    { callee: callee.text, size, options: parts?.options },
    name,
    true,
    false,
    sf,
  );
}

const stageAttribute = (d: ts.Decorator): boolean => {
  const e = ts.isCallExpression(d.expression) ? d.expression.expression : d.expression;
  return ts.isIdentifier(e) && isCallee(e.text) && declaresEntry(e.text);
};

export function refuseStageCalls(sf: ts.SourceFile, diagnostics: TsCompilerDiagnostic[]): void {
  const refuse = (at: ts.Node, message: string): void =>
    void diagnostics.push(makeDiagnostic(sf, at, message, TS_CODES.ATTRIBUTE_NAME));
  const visit = (statements: readonly ts.Statement[], top: boolean): void => {
    for (const stmt of statements) {
      if (ts.isModuleDeclaration(stmt)) {
        let body = stmt.body;
        while (body !== undefined && ts.isModuleDeclaration(body)) body = body.body;
        if (body !== undefined && ts.isModuleBlock(body)) visit(body.statements, false);
        continue;
      }
      const sc = stageCallOf(stmt);
      if (sc !== undefined) {
        const name = sc.declaration.name.text;
        refuse(sc.call.expression, stageCallRefusal(sc, name, sc.exported, true, sf));
        continue;
      }
      if (ts.isVariableStatement(stmt) && (stmt.declarationList.flags & ts.NodeFlags.Const) !== 0) {
        for (const d of stmt.declarationList.declarations) {
          if (d.initializer === undefined || !isStageCall(d.initializer)) continue;
          const callee = (d.initializer as ts.CallExpression).expression as ts.Identifier;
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
        ts.isFunctionDeclaration(stmt) &&
        (stmt.modifiers?.filter(ts.isDecorator).some(stageAttribute) ?? false)
      ) {
        const keyword = stmt.modifiers?.find((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
        if (keyword !== undefined) refuse(keyword, defaultEntryRefusal(stmt.name?.text));
      }
    }
  };
  visit(sf.statements, true);
}

export function looseStageCallOf(stmt: ts.Statement): ts.Identifier | undefined {
  const expr =
    ts.isExpressionStatement(stmt) || (ts.isExportAssignment(stmt) && stmt.isExportEquals !== true)
      ? stmt.expression
      : undefined;
  return expr !== undefined && partsOf(expr) !== undefined
    ? ((expr as ts.CallExpression).expression as ts.Identifier)
    : undefined;
}
