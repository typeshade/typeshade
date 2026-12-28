// Implements: Rule 4.2, Rule 12.7 (docs/language-design.md; traced in reqs/).

import type { Node, SourceFile, Statement } from 'typescript/ast';
import {
  isBindingElement,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { isModule } from '../../compiler/ts/type-map/builtin-declarations.js';
import { isDeclaredByLibrary } from '../../compiler/ts/type-map/library-addition.js';
import { libraryCollisionStart } from '../../compiler/ts/type-map/script-declarations.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import { spanEnd, spanOfNode } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

const NAME_NOT_FOUND: ReadonlySet<number> = new Set([
  2304, 2305, 2306, 2307, 2459, 2460, 2503, 2552, 2580, 2581, 2582, 2583, 2584, 2591, 2592, 2593,
  2614, 2662, 2663, 2688, 2694, 2724, 2792,
]);

const MEMBER_MERGE: ReadonlySet<number> = new Set([2687, 2717]);

const COLLISIONS: ReadonlySet<number> = new Set([2300, 2428, 2567, 2687, 2717, 2813, 2814]);

const isSemantic = (code: number): boolean =>
  (code >= 2000 && code < 3000) || (code >= 7000 && code < 8000) || (code >= 18000 && code < 19000);

const nameOf = (node: Node): string | undefined => {
  const name = (node as { name?: Node }).name;
  return name !== undefined && isIdentifier(name) ? name.text : undefined;
};

function boundNames(name: Node | undefined): string[] {
  if (name === undefined) return [];
  if (isIdentifier(name)) return [name.text];
  const out: string[] = [];
  name.forEachChild((element) => {
    if (isBindingElement(element)) out.push(...boundNames(element.name));
  });
  return out;
}

function declaredBy(statement: Statement): readonly string[] {
  if (isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap((d) => boundNames(d.name));
  const declared = nameOf(statement);
  return declared === undefined ? [] : [declared];
}

function namesWritten(statement: Node): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (node: Node): void => {
    if (isIdentifier(node)) out.add(node.text);
    node.forEachChild(visit);
  };
  visit(statement);
  return out;
}

function reachedBy(sourceFile: SourceFile, names: ReadonlySet<string>): Statement[] {
  const writers = new Map<string, Statement[]>();
  for (const statement of sourceFile.statements) {
    for (const name of namesWritten(statement)) {
      const found = writers.get(name);
      if (found === undefined) writers.set(name, [statement]);
      else found.push(statement);
    }
  }
  const reached = new Set<Statement>();
  const queued = new Set(names);
  const queue = [...names];
  for (let i = 0; i < queue.length; i++) {
    for (const statement of writers.get(queue[i]!) ?? []) {
      if (reached.has(statement)) continue;
      reached.add(statement);
      for (const name of declaredBy(statement)) {
        if (queued.has(name)) continue;
        queued.add(name);
        queue.push(name);
      }
    }
  }
  return [...reached];
}

function reportedMembers(
  sourceFile: SourceFile,
  compilerErrors: readonly TypeshadeDiagnostic[],
): Node[] {
  const members = sourceFile.statements.flatMap((statement) =>
    isInterfaceDeclaration(statement) && isDeclaredByLibrary(statement.name.text)
      ? [...statement.members]
      : [],
  );
  return members.filter((member) => {
    const span = spanOfNode(member, sourceFile);
    return compilerErrors.some(
      (error) => error.span.start >= span.start && error.span.start < spanEnd(span),
    );
  });
}

function refusedGlobals(
  sourceFile: SourceFile,
  compilerErrors: readonly TypeshadeDiagnostic[],
): Node[] {
  return sourceFile.statements.filter((statement) => {
    if (!isModuleDeclaration(statement) || nameOf(statement) !== 'global') return false;
    const span = spanOfNode(statement, sourceFile);
    return compilerErrors.some(
      ({ code, span: { start } }) =>
        code === TS_CODES.TOP_LEVEL && start >= span.start && start < spanEnd(span),
    );
  });
}

export function redeclaredLibraryNames(
  sourceFile: SourceFile,
  compilerErrors: readonly TypeshadeDiagnostic[],
): {
  readonly names: ReadonlySet<string>;
  readonly reached: readonly Statement[];
  readonly reported: readonly Node[];
  readonly globals: readonly Node[];
} {
  const globals = refusedGlobals(sourceFile, compilerErrors);
  if (isModule(sourceFile)) return { names: new Set(), reached: [], reported: [], globals };
  const names = new Set<string>();
  for (const error of compilerErrors) {
    if (error.code !== TS_CODES.DUPLICATE_SYMBOL) continue;
    const text = sourceFile.text.slice(error.span.start, spanEnd(error.span));
    if (isDeclaredByLibrary(text) && error.message.startsWith(libraryCollisionStart(text)))
      names.add(text);
  }
  const reached = names.size === 0 ? [] : reachedBy(sourceFile, names);
  return { names, reached, reported: reportedMembers(sourceFile, compilerErrors), globals };
}

export function repeatsLibraryRedeclaration(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  redeclared: ReturnType<typeof redeclaredLibraryNames>,
): boolean {
  if (
    redeclared.reached.length === 0 &&
    redeclared.reported.length === 0 &&
    redeclared.globals.length === 0
  )
    return false;
  const code = Number(ruleCodeOf(context, diagnostic));
  const { sourceFile } = context;
  const holds = (node: Node): boolean => {
    const span = spanOfNode(node, sourceFile);
    return diagnostic.span.start >= span.start && diagnostic.span.start < spanEnd(span);
  };
  if (COLLISIONS.has(code) && redeclared.globals.some(holds)) return true;
  if (MEMBER_MERGE.has(code) && redeclared.reported.some(holds)) return true;
  return isSemantic(code) && !NAME_NOT_FOUND.has(code) && redeclared.reached.some(holds);
}
