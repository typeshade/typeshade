import ts from 'typescript';

function binds(name: ts.BindingName, wanted: string): boolean {
  if (ts.isIdentifier(name)) return name.text === wanted;
  return name.elements.some((e) => !ts.isOmittedExpression(e) && binds(e.name, wanted));
}

function inList(list: ts.VariableDeclarationList, name: string): ts.Node | undefined {
  return list.declarations.find((d) => binds(d.name, name));
}

function inStatements(statements: readonly ts.Statement[], name: string): ts.Node | undefined {
  let signature: ts.Node | undefined;
  for (const st of statements) {
    if (ts.isVariableStatement(st)) {
      const found = inList(st.declarationList, name);
      if (found !== undefined) return found;
    } else if (ts.isFunctionDeclaration(st) && st.name?.text === name) {
      if (st.body !== undefined) return st;
      signature = st;
    } else if (
      (ts.isClassDeclaration(st) || ts.isEnumDeclaration(st) || ts.isModuleDeclaration(st)) &&
      st.name?.text === name
    )
      return st;
  }
  return signature;
}

function hoisted(node: ts.Node, name: string): ts.Node | undefined {
  return ts.forEachChild(node, (child) => {
    if (ts.isFunctionLike(child) || ts.isClassLike(child)) return undefined;
    const found =
      ts.isVariableDeclarationList(child) && (child.flags & ts.NodeFlags.BlockScoped) === 0
        ? inList(child, name)
        : undefined;
    return found ?? hoisted(child, name);
  });
}

function declaredIn(scope: ts.Node, name: string): ts.Node | undefined {
  if (ts.isFunctionLike(scope)) {
    const own = ts.isFunctionExpression(scope) && scope.name?.text === name ? scope : undefined;
    return scope.parameters.find((p) => binds(p.name, name)) ?? hoisted(scope, name) ?? own;
  }
  if (ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isModuleBlock(scope))
    return inStatements(scope.statements, name);
  if (ts.isCaseBlock(scope))
    return inStatements(
      scope.clauses.flatMap((c) => [...c.statements]),
      name,
    );
  if (
    (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) &&
    scope.initializer !== undefined &&
    ts.isVariableDeclarationList(scope.initializer)
  )
    return inList(scope.initializer, name);
  if (ts.isCatchClause(scope)) {
    const caught = scope.variableDeclaration;
    return caught !== undefined && binds(caught.name, name) ? caught : undefined;
  }
  return ts.isClassExpression(scope) && scope.name?.text === name ? scope : undefined;
}

export function declarationNamed(name: string, at: ts.Node): ts.Node | undefined {
  for (let scope = at.parent as ts.Node | undefined; scope !== undefined; scope = scope.parent) {
    const found = declaredIn(scope, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

interface Receiver {
  readonly holder: ts.ClassLikeDeclaration;
  readonly isStatic: boolean;
}

const isStaticMember = (member: ts.ClassElement): boolean =>
  ts.isClassStaticBlockDeclaration(member) ||
  (ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Static) !== 0;

function thisAt(node: ts.Node): Receiver | undefined {
  for (let at = node; at.parent !== undefined; at = at.parent) {
    if (ts.isClassElement(at) && ts.isClassLike(at.parent))
      return { holder: at.parent, isStatic: isStaticMember(at) };
    if (ts.isFunctionDeclaration(at) || ts.isFunctionExpression(at)) return undefined;
  }
  return undefined;
}

function baseOf(holder: ts.ClassLikeDeclaration): ts.ClassDeclaration | undefined {
  const clause = holder.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword);
  const base = clause?.types[0]?.expression;
  if (base === undefined || !ts.isIdentifier(base)) return undefined;
  const found = declarationNamed(base.text, holder);
  return found !== undefined && ts.isClassDeclaration(found) ? found : undefined;
}

export function receiverOf(expression: ts.Expression): Receiver | undefined {
  if (expression.kind === ts.SyntaxKind.ThisKeyword) return thisAt(expression);
  if (expression.kind === ts.SyntaxKind.SuperKeyword) {
    const own = thisAt(expression);
    const base = own === undefined ? undefined : baseOf(own.holder);
    return base === undefined ? undefined : { holder: base, isStatic: own!.isStatic };
  }
  if (!ts.isIdentifier(expression)) return undefined;
  const found = declarationNamed(expression.text, expression);
  return found !== undefined && ts.isClassDeclaration(found)
    ? { holder: found, isStatic: true }
    : undefined;
}

const nameOf = (member: ts.ClassElement): string | undefined => {
  const name = member.name;
  return name === undefined || ts.isComputedPropertyName(name) ? undefined : name.text;
};

export function membersNamed(receiver: Receiver, name: string): readonly ts.ClassElement[] {
  const seen = new Set<ts.ClassLikeDeclaration>();
  for (
    let holder: ts.ClassLikeDeclaration | undefined = receiver.holder;
    holder !== undefined && !seen.has(holder);
    holder = baseOf(holder)
  ) {
    seen.add(holder);
    const found = holder.members.filter(
      (m) => isStaticMember(m) === receiver.isStatic && nameOf(m) === name,
    );
    if (found.length > 0) return found;
  }
  return [];
}

export function anyMembersNamed(
  sourceFile: ts.SourceFile,
  name: string,
  called: boolean,
): readonly ts.ClassElement[] {
  return sourceFile.statements
    .filter(ts.isClassDeclaration)
    .flatMap((holder) =>
      holder.members.filter(
        (m) =>
          nameOf(m) === name &&
          (ts.isAccessor(m) ||
            (ts.isPropertyDeclaration(m) && isStaticMember(m)) ||
            (called && (ts.isMethodDeclaration(m) || ts.isPropertyDeclaration(m)))),
      ),
    );
}

export function isCalled(node: ts.Expression): boolean {
  let at: ts.Node = node;
  while (ts.isParenthesizedExpression(at.parent) || ts.isNonNullExpression(at.parent))
    at = at.parent;
  return ts.isCallExpression(at.parent) && at.parent.expression === at;
}
