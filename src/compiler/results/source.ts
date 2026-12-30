import { SyntaxKind } from 'typescript/ast';
import type { ClassLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isGetAccessorDeclaration,
  isHeritageClause,
  isIdentifier,
  isMethodDeclaration,
  isParameterDeclaration,
  isPropertyAssignment,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../core/ir/index.js';
import { sourceSpanOf } from '../../core/ir/span.js';
import type { Declarations } from './names.js';
import { parseSourceFile } from '../ts/program/source-file.js';

export interface Uncompiled {
  readonly name: string;
  readonly line: number;
  readonly why: string;
}

export interface SourceFacts {
  readonly uncompiled: readonly Uncompiled[];
  readonly declaresReceiver: (f: FuncDecl) => boolean;
}

export const NEVER_TYPED = 'nothing calls it, so its types are not known';
export const NOT_HELD = 'the compiled program does not hold it';

type Declared = Node & {
  readonly body?: Node;
  readonly parameters?: readonly Node[];
  readonly typeParameters?: readonly Node[];
};

function isDeclaration(n: Node): n is Declared {
  if ((n as Declared).body === undefined) return false;
  if (
    isFunctionDeclaration(n) ||
    isMethodDeclaration(n) ||
    isGetAccessorDeclaration(n) ||
    isSetAccessorDeclaration(n) ||
    isConstructorDeclaration(n)
  )
    return true;
  const holder = n.parent;
  return (
    (isArrowFunction(n) || isFunctionExpression(n)) &&
    holder !== undefined &&
    (isVariableDeclaration(holder) || isPropertyDeclaration(holder) || isPropertyAssignment(holder))
  );
}

function aliasesOfFunctions(sourceFile: SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (n: Node): void => {
    if (isTypeAliasDeclaration(n) && isFunctionTypeNode(n.type)) out.add(n.name.text);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

function whyUncompiled(n: Declared, aliases: ReadonlySet<string>): string {
  const generic = (d: Node): boolean => ((d as Declared).typeParameters?.length ?? 0) > 0;
  const holder = n.parent;
  const owner = holder !== undefined && isPropertyDeclaration(holder) ? holder.parent : holder;
  const takesFunction = (n.parameters ?? []).some((p) => {
    const type = isParameterDeclaration(p) ? p.type : undefined;
    if (type === undefined) return false;
    if (isFunctionTypeNode(type)) return true;
    return (
      isTypeReferenceNode(type) && isIdentifier(type.typeName) && aliases.has(type.typeName.text)
    );
  });
  const inGeneric = owner !== undefined && isClassLikeDeclaration(owner) && generic(owner);
  return generic(n) || inGeneric || takesFunction ? NEVER_TYPED : NOT_HELD;
}

function initializes(c: ClassLikeDeclaration): boolean {
  if (c.members.some((m) => isConstructorDeclaration(m) && m.body !== undefined)) return false;
  return c.members.some(
    (m) =>
      isPropertyDeclaration(m) &&
      m.initializer !== undefined &&
      !isArrowFunction(m.initializer) &&
      !isFunctionExpression(m.initializer) &&
      !(m.modifiers ?? []).some((k) => k.kind === SyntaxKind.StaticKeyword),
  );
}

function liveClasses(
  sourceFile: SourceFile,
  compiled: ReadonlySet<Node | undefined>,
): ReadonlySet<Node> {
  const classes = new Map<string, ClassLikeDeclaration>();
  const used: { readonly name: string; readonly inside: ReadonlySet<Node> }[] = [];
  const queue: ClassLikeDeclaration[] = [];
  const visit = (n: Node, inside: ReadonlySet<Node>): void => {
    if (isHeritageClause(n)) return;
    if (compiled.has(n)) {
      const owner = isConstructorDeclaration(n) ? n.parent : n;
      if (isClassLikeDeclaration(owner)) queue.push(owner);
    }
    let within = inside;
    if (isClassLikeDeclaration(n) && n.name !== undefined) {
      classes.set(n.name.getText(sourceFile), n);
      within = new Set([...inside, n]);
    }
    if (isIdentifier(n)) used.push({ name: n.text, inside: within });
    n.forEachChild((child) => visit(child, within));
  };
  visit(sourceFile, new Set());
  for (const { name, inside } of used) {
    const named = classes.get(name);
    if (named !== undefined && !inside.has(named)) queue.push(named);
  }
  const live = new Set<Node>();
  for (const c of queue) {
    if (live.has(c)) continue;
    live.add(c);
    for (const clause of c.heritageClauses ?? [])
      for (const type of clause.types) {
        const base = classes.get(type.getText(sourceFile).split('<')[0]!.trim());
        if (base !== undefined) queue.push(base);
      }
  }
  return live;
}

export function sourceFacts(
  path: string,
  text: string,
  funcs: readonly FuncDecl[],
  { at, describe }: Declarations,
): SourceFacts {
  const sourceFile = parseSourceFile(path, text);
  const nodeOf = (f: FuncDecl): Node | undefined => {
    const span = sourceSpanOf(f);
    return span === undefined || span.file !== path ? undefined : at(sourceFile, span);
  };
  const compiled = new Set(funcs.map(nodeOf));
  const aliases = aliasesOfFunctions(sourceFile);
  const live = liveClasses(sourceFile, compiled);
  const held = (n: Node): boolean =>
    compiled.has(n) ||
    (n.parent !== undefined && isPropertyDeclaration(n.parent) && compiled.has(n.parent));
  const uncompiled: Uncompiled[] = [];
  const visit = (n: Node): void => {
    const body = isDeclaration(n) && !held(n);
    if (body || (isClassLikeDeclaration(n) && !live.has(n) && initializes(n))) {
      const line = sourceFile.getLineAndCharacterOfPosition(n.getStart(sourceFile)).line + 1;
      const why = whyUncompiled(n as Declared, aliases);
      uncompiled.push({ name: describe(n, sourceFile), line, why });
      if (body) return;
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return {
    uncompiled,
    declaresReceiver: (f) =>
      ((nodeOf(f) as Declared | undefined)?.parameters ?? []).some(
        (p) => isParameterDeclaration(p) && isIdentifier(p.name) && p.name.text === 'self_',
      ),
  };
}
