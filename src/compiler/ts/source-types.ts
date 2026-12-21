import { SyntaxKind } from 'typescript/ast';
import type {
  BindingElement,
  BindingName,
  CallExpression,
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  MethodDeclaration,
  Node,
  ParameterDeclaration,
  PropertyDeclaration,
  SourceFile,
  Statement,
  TypeNode,
  VariableDeclaration,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrayTypeNode,
  isArrowFunction,
  isBindingElement,
  isBlock,
  isCallExpression,
  isCaseClause,
  isClassDeclaration,
  isConditionalExpression,
  isConstructorDeclaration,
  isDefaultClause,
  isElementAccessExpression,
  isEnumDeclaration,
  isForInStatement,
  isForOfStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isImportDeclaration,
  isInterfaceDeclaration,
  isIterationStatement,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNewExpression,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isArrayBindingPattern,
  isParameterDeclaration,
  isParenthesizedTypeNode,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSourceFile,
  isTupleTypeNode,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import type { ShaderType } from '../../core/ir/types.js';
import { isReadonlyArrayOperator } from './type-map/readonly-array.js';
import {
  bare,
  fileFunction,
  namedTypeWritesAnObject,
  writesAnObject,
} from './object-reference/places.js';
import { isCodeSignature } from './syntax/code-signature.js';

export function membersNamed(name: string, sourceFile: SourceFile): readonly Node[] {
  let byName = MEMBERS.get(sourceFile);
  if (byName === undefined) {
    byName = new Map();
    const index = byName;
    const visit = (n: Node): void => {
      if (
        (isPropertyDeclaration(n) ||
          isPropertySignatureDeclaration(n) ||
          isGetAccessorDeclaration(n) ||
          isMethodDeclaration(n) ||
          isMethodSignatureDeclaration(n) ||
          (isParameterDeclaration(n) &&
            isConstructorDeclaration(n.parent) &&
            n.modifiers?.length)) &&
        n.name !== undefined &&
        (isIdentifier(n.name) || isPrivateIdentifier(n.name))
      ) {
        const list = index.get(n.name.text) ?? [];
        list.push(n);
        index.set(n.name.text, list);
      }
      n.forEachChild(visit);
    };
    visit(sourceFile);
    MEMBERS.set(sourceFile, byName);
  }
  return byName.get(name) ?? [];
}
const MEMBERS = new WeakMap<SourceFile, Map<string, Node[]>>();

function isField(name: string, sourceFile: SourceFile): boolean {
  const members = membersNamed(name, sourceFile);
  return (
    members.length > 0 &&
    members.every(
      (m) =>
        isPropertyDeclaration(m) || isPropertySignatureDeclaration(m) || isParameterDeclaration(m),
    )
  );
}

export function isPlainPlace(e: Expression, sourceFile: SourceFile): boolean {
  let at = bare(e);
  for (;;) {
    if (isIdentifier(at) || at.kind === SyntaxKind.ThisKeyword) return true;
    if (isPropertyAccessExpression(at)) {
      if (!isField(at.name.text, sourceFile)) return false;
      at = bare(at.expression);
    } else if (isElementAccessExpression(at)) at = bare(at.expression);
    else return false;
  }
}

const VALUE_METHODS = new Set([
  'indexOf',
  'lastIndexOf',
  'includes',
  'some',
  'every',
  'findIndex',
  'forEach',
  'push',
  'join',
]);

export interface NamedSourceType {
  readonly named: string;
}

export type SourceType = TypeNode | NamedSourceType;

export function elementType(type: SourceType | undefined): TypeNode | undefined {
  if (type !== undefined && 'named' in type) return undefined;
  let at = type;
  while (at !== undefined && isParenthesizedTypeNode(at)) at = at.type;
  while (
    at !== undefined &&
    isTypeReferenceNode(at) &&
    isIdentifier(at.typeName) &&
    ['uniform', 'storage', 'workgroup'].includes(at.typeName.text)
  )
    at = at.typeArguments?.[0];
  if (at === undefined) return undefined;
  if (isReadonlyArrayOperator(at)) return at.type.elementType;
  if (isArrayTypeNode(at)) return at.elementType;
  if (isTupleTypeNode(at)) return at.elements[0];
  if (
    isTypeReferenceNode(at) &&
    isIdentifier(at.typeName) &&
    ['array', 'Array', 'ReadonlyArray'].includes(at.typeName.text)
  )
    return at.typeArguments?.[0];
  return undefined;
}

export class Reader {
  constructor(
    readonly sourceFile: SourceFile,
    readonly lowered?: (e: Expression) => ShaderType | undefined,
  ) {}

  declOf(
    name: string,
    at: Node,
  ): ParameterDeclaration | VariableDeclaration | BindingElement | undefined {
    type Decl = ParameterDeclaration | VariableDeclaration | BindingElement;
    const inName = (d: Decl, n: BindingName): Decl | undefined => {
      if (isIdentifier(n)) return n.text === name ? d : undefined;
      for (const el of n.elements) {
        if (el.name === undefined) continue;
        const hit = inName(el, el.name);
        if (hit !== undefined) return hit;
      }
      return undefined;
    };
    const inList = (list: VariableDeclarationList): Decl | undefined => {
      for (const d of list.declarations) {
        const hit = inName(d, d.name);
        if (hit !== undefined) return hit;
      }
      return undefined;
    };
    const inStatements = (statements: readonly Statement[]): Decl | undefined => {
      for (const st of statements) {
        if (!isVariableStatement(st)) continue;
        const hit = inList(st.declarationList);
        if (hit !== undefined) return hit;
      }
      return undefined;
    };
    for (let scope = at.parent; scope !== undefined; scope = scope.parent) {
      let hit: Decl | undefined;
      if (isBlock(scope) || isSourceFile(scope) || isModuleBlock(scope))
        hit = inStatements(scope.statements);
      else if (isCaseClause(scope) || isDefaultClause(scope)) hit = inStatements(scope.statements);
      else if (isForStatement(scope) || isForOfStatement(scope) || isForInStatement(scope))
        hit =
          scope.initializer !== undefined && isVariableDeclarationList(scope.initializer)
            ? inList(scope.initializer)
            : undefined;
      else if (isCodeSignature(scope)) {
        for (const q of scope.parameters) {
          hit = inName(q, q.name);
          if (hit !== undefined) break;
        }
      }
      if (hit !== undefined) return hit;
    }
    return undefined;
  }

  private patternNameIsObject(d: BindingElement): boolean {
    const pattern = d.parent;
    const holder = pattern.parent;
    if (isObjectBindingPattern(pattern)) {
      const key = d.propertyName ?? d.name;
      if (key === undefined || !isIdentifier(key)) return true;
      const members = membersNamed(key.text, this.sourceFile);
      if (members.length === 0) return false;
      return members.some((m) => {
        if (isMethodDeclaration(m) || isMethodSignatureDeclaration(m)) return false;
        const field = m as PropertyDeclaration;
        if (field.type !== undefined) return writesAnObject(field.type, this.sourceFile);
        return field.initializer !== undefined && this.isObject(field.initializer);
      });
    }
    if (!isVariableDeclaration(holder) || holder.initializer === undefined) return true;
    const init = bare(holder.initializer);
    if (isArrayLiteralExpression(init) && isArrayBindingPattern(pattern)) {
      const at = init.elements[pattern.elements.indexOf(d)];
      return at === undefined || this.isObject(at);
    }
    const elem = elementType(this.typeOf(init));
    return elem === undefined || writesAnObject(elem, this.sourceFile);
  }

  declaresName(name: string, at: Node): boolean {
    if (this.declOf(name, at) !== undefined) return true;
    return this.sourceFile.statements.some(
      (st) =>
        ((isFunctionDeclaration(st) ||
          isClassDeclaration(st) ||
          isModuleDeclaration(st) ||
          isEnumDeclaration(st)) &&
          st.name?.getText(this.sourceFile) === name) ||
        (isVariableStatement(st) &&
          st.declarationList.declarations.some((d) => d.name.getText(this.sourceFile) === name)) ||
        (isImportDeclaration(st) &&
          (st.importClause?.getText(this.sourceFile) ?? '').match(new RegExp(`\\b${name}\\b`)) !==
            null),
    );
  }

  private readonly reading = new Set<Node>();

  typeOf(e: Expression): SourceType | undefined {
    const x = bare(e);
    if (this.reading.has(x)) return undefined;
    this.reading.add(x);
    try {
      return this.typeOfNow(x);
    } finally {
      this.reading.delete(x);
    }
  }

  private typeOfNow(x: Expression): SourceType | undefined {
    if (isIdentifier(x)) {
      const d = this.declOf(x.text, x);
      if (d === undefined || isBindingElement(d)) return undefined;
      if (d.type !== undefined) return d.type;
      const list = isVariableDeclaration(d) ? d.parent : undefined;
      if (list !== undefined && isVariableDeclarationList(list) && isForOfStatement(list.parent))
        return elementType(this.typeOf(list.parent.expression));
      if (d.initializer !== undefined) return this.typeOf(d.initializer);
      return undefined;
    }
    if (isPropertyAccessExpression(x)) {
      const types = membersNamed(x.name.text, this.sourceFile)
        .map((m) =>
          isMethodDeclaration(m) || isMethodSignatureDeclaration(m)
            ? undefined
            : (m as PropertyDeclaration).type,
        )
        .filter((t): t is TypeNode => t !== undefined);
      return types.length === 1 ? types[0] : undefined;
    }
    if (isElementAccessExpression(x)) return elementType(this.typeOf(x.expression));
    if (isCallExpression(x)) return fileFunction(x, this.sourceFile)?.type;
    if (isNewExpression(x) && isIdentifier(x.expression)) return { named: x.expression.text };
    return undefined;
  }

  isObject(e: Expression): boolean {
    const x = bare(e);
    if (this.objects.has(x)) return false;
    this.objects.add(x);
    try {
      return this.isObjectNow(x);
    } finally {
      this.objects.delete(x);
    }
  }
  private readonly objects = new Set<Node>();

  private isObjectNow(x: Expression): boolean {
    if (x.kind === SyntaxKind.ThisKeyword) return true;
    if (isNewExpression(x) || isObjectLiteralExpression(x)) return true;
    if (isArrayLiteralExpression(x)) return true;
    if (isConditionalExpression(x)) return this.isObject(x.whenTrue) || this.isObject(x.whenFalse);
    if (isIdentifier(x)) {
      const d = this.declOf(x.text, x);
      if (d === undefined) return false;
      if (isBindingElement(d)) return this.patternNameIsObject(d);
      const t = this.typeOf(x);
      if (t !== undefined && 'named' in t) {
        return namedTypeWritesAnObject(t.named, undefined, this.sourceFile);
      }
      if (t !== undefined) return writesAnObject(t, this.sourceFile);
      if (isParameterDeclaration(d)) return true;
      const list = d.parent;
      if (isVariableDeclarationList(list) && isForOfStatement(list.parent)) {
        return this.isObject(list.parent.expression);
      }
      return d.initializer !== undefined && this.isObject(d.initializer);
    }
    if (isPropertyAccessExpression(x)) {
      const members = membersNamed(x.name.text, this.sourceFile);
      if (members.length === 0) return false;
      return members.some((m) => {
        if (isMethodDeclaration(m) || isMethodSignatureDeclaration(m)) return false;
        const d = m as PropertyDeclaration;
        if (d.type !== undefined) return writesAnObject(d.type, this.sourceFile);
        return d.initializer !== undefined && this.isObject(d.initializer);
      });
    }
    if (isElementAccessExpression(x)) {
      const t = this.typeOf(x.expression);
      if (t !== undefined) {
        const elem = elementType(t);
        return elem !== undefined && writesAnObject(elem, this.sourceFile);
      }
      return this.isObject(x.expression);
    }
    if (isCallExpression(x)) {
      const callee = fileFunction(x, this.sourceFile);
      if (callee !== undefined)
        return callee.type === undefined || writesAnObject(callee.type, this.sourceFile);
      const local = this.localFunction(x);
      if (local !== undefined)
        return local.type === undefined || writesAnObject(local.type, this.sourceFile);
      if (isPropertyAccessExpression(x.expression)) {
        const name = x.expression.name.text;
        const methods = membersNamed(name, this.sourceFile).filter(
          (m) => isMethodDeclaration(m) || isMethodSignatureDeclaration(m),
        ) as MethodDeclaration[];
        if (methods.length > 0)
          return methods.some(
            (m) => m.type === undefined || writesAnObject(m.type, this.sourceFile),
          );
        if (!this.isObject(x.expression.expression) || VALUE_METHODS.has(name)) return false;
        const f = x.arguments[0] === undefined ? undefined : bare(x.arguments[0]);
        if (name === 'map' && f !== undefined && isArrowFunction(f)) {
          if (f.type !== undefined) return writesAnObject(f.type, this.sourceFile);
          return isBlock(f.body) || this.isObject(f.body);
        }
        if (name === 'reduce' || name === 'reduceRight') {
          const start = x.arguments[1];
          return start === undefined || this.isObject(start);
        }
        return true;
      }
      return false;
    }
    return false;
  }

  localFunction(call: CallExpression): FunctionLikeDeclaration | undefined {
    const callee = bare(call.expression);
    if (!isIdentifier(callee)) return undefined;
    const d = this.declOf(callee.text, callee);
    if (d !== undefined && isVariableDeclaration(d) && d.initializer !== undefined) {
      const f = bare(d.initializer);
      if (isArrowFunction(f) || isFunctionExpression(f)) return f;
    }
    for (let scope: Node | undefined = callee.parent; scope !== undefined; scope = scope.parent) {
      if (!isBlock(scope)) continue;
      for (const st of scope.statements) {
        if (isFunctionDeclaration(st) && st.name?.text === callee.text && st.body) return st;
      }
    }
    return undefined;
  }

  hasObjectField(e: Expression): boolean {
    let t = this.typeOf(e);
    while (t !== undefined && !('named' in t) && isParenthesizedTypeNode(t)) t = t.type;
    if (t === undefined) return true;
    let members: readonly Node[] | undefined;
    const name =
      'named' in t
        ? t.named
        : isTypeReferenceNode(t) && isIdentifier(t.typeName)
          ? t.typeName.text
          : undefined;
    if (!('named' in t) && isTypeLiteralNode(t)) members = t.members;
    else if (name !== undefined) {
      for (const st of this.sourceFile.statements) {
        if ((isInterfaceDeclaration(st) || isClassDeclaration(st)) && st.name?.text === name)
          members = st.members;
        if (isTypeAliasDeclaration(st) && st.name.text === name && isTypeLiteralNode(st.type))
          members = st.type.members;
      }
    }
    if (members === undefined) return true;
    return members.some(
      (m) =>
        (isPropertySignatureDeclaration(m) || isPropertyDeclaration(m)) &&
        (m.type === undefined || writesAnObject(m.type, this.sourceFile)),
    );
  }
}

export function eachOwn(body: Node, visit: (n: Node) => void): void {
  const walk = (n: Node): void => {
    if (n !== body && isFunctionLike(n) && !isArrowFunction(n)) return;
    visit(n);
    n.forEachChild(walk);
  };
  walk(body);
}

export function loopsAround(n: Node, body: Node): Node[] {
  const out: Node[] = [];
  for (let at: Node | undefined = n.parent; at !== undefined && at !== body; at = at.parent) {
    if (isIterationStatement(at, false)) out.push(at);
  }
  return out;
}

export const within = (n: Node, outer: Node): boolean =>
  n.getStart() >= outer.getStart() && n.end <= outer.end;

export const isStatement = (n: Node): boolean =>
  n.kind >= SyntaxKind.FirstStatement && n.kind <= SyntaxKind.LastStatement && !isBlock(n);

export function isPropertyName(n: Identifier): boolean {
  const p = n.parent;
  return (
    (isPropertyAccessExpression(p) && p.name === n) ||
    (isPropertyAssignment(p) && p.name === n) ||
    (isVariableDeclaration(p) && p.name === n)
  );
}
