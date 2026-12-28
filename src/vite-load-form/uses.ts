export interface Node {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [key: string]: unknown;
}

export interface Uses {
  readonly direct: (program: string) => boolean;
  readonly wholeSources: ReadonlySet<string>;
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

const childrenOf = (node: Node): (readonly [string, Node])[] =>
  Object.entries(node).flatMap(([key, value]) =>
    (Array.isArray(value) ? value : [value]).filter(isNode).map((child) => [key, child] as const),
  );

const isIdentifier = (value: unknown): value is Node & { readonly name: string } =>
  isNode(value) && value.type === 'Identifier';

const NAMED_BY_KEY: Readonly<Record<string, string>> = {
  MemberExpression: 'property',
  Property: 'key',
  MethodDefinition: 'key',
  PropertyDefinition: 'key',
};

const isPlainName = (parent: Node, key: string): boolean =>
  (NAMED_BY_KEY[parent.type] === key && parent['computed'] !== true) ||
  (parent.type === 'ExportSpecifier' && key === 'exported');

const DECLARING: Readonly<Record<string, readonly string[]>> = {
  VariableDeclarator: ['id'],
  FunctionDeclaration: ['id', 'params'],
  FunctionExpression: ['id', 'params'],
  ArrowFunctionExpression: ['params'],
  ClassDeclaration: ['id'],
  ClassExpression: ['id'],
  CatchClause: ['param'],
};

function namesIn(pattern: Node): string[] {
  if (isIdentifier(pattern)) return [pattern.name];
  return childrenOf(pattern)
    .filter(
      ([key]) =>
        !isPlainName(pattern, key) && !(pattern.type === 'AssignmentPattern' && key === 'right'),
    )
    .flatMap(([, child]) => namesIn(child));
}

function memberName(callee: Node): string | undefined {
  const property = callee['property'];
  return callee.type === 'MemberExpression' &&
    callee['computed'] !== true &&
    (callee['object'] as Node).type !== 'Super' &&
    isIdentifier(property)
    ? property.name
    : undefined;
}

function deviceOpeners(program: Node, runtimes: ReadonlySet<string>) {
  const functions = new Set<string>();
  const namespaces = new Set<string>();
  for (const node of program['body'] as readonly Node[]) {
    if (node.type !== 'ImportDeclaration') continue;
    if (!runtimes.has((node['source'] as Node)['value'] as string)) continue;
    for (const specifier of node['specifiers'] as readonly Node[]) {
      const local = (specifier['local'] as Node)['name'] as string;
      if (specifier.type === 'ImportNamespaceSpecifier') namespaces.add(local);
      else if ((specifier['imported'] as Node | undefined)?.['name'] === 'createDevice')
        functions.add(local);
    }
  }
  return { functions, namespaces };
}

function programsOf(options: unknown): readonly Node[] {
  if (!isNode(options) || options.type !== 'ObjectExpression') return [];
  return (options['properties'] as readonly Node[]).flatMap((property) => {
    if (property.type !== 'Property' || property['computed'] === true) return [];
    const key = property['key'] as Node;
    const list = property['value'] as Node;
    if ((key['name'] ?? key['value']) !== 'programs' || list.type !== 'ArrayExpression') return [];
    return (list['elements'] as readonly unknown[]).filter(isIdentifier);
  });
}

function textOf(source: unknown): string | undefined {
  if (!isNode(source)) return undefined;
  const [only, ...rest] = (source['quasis'] ?? []) as readonly Node[];
  const text =
    source.type === 'TemplateLiteral' && rest.length === 0
      ? (only?.['value'] as { readonly cooked?: unknown } | undefined)?.cooked
      : source['value'];
  return typeof text === 'string' ? text : undefined;
}

function wholeSource(node: Node): string | undefined {
  const specifiers = (node['specifiers'] ?? []) as readonly Node[];
  const takesWhole =
    node.type === 'ImportExpression' ||
    node.type === 'ExportAllDeclaration' ||
    (node.type === 'ImportDeclaration' &&
      specifiers.some((s) => s.type === 'ImportNamespaceSpecifier')) ||
    (node.type === 'ExportNamedDeclaration' &&
      specifiers.some((s) => {
        const local = s['local'] as Node;
        return (local['name'] ?? local['value']) === 'default';
      }));
  return takesWhole ? textOf(node['source']) : undefined;
}

export function onlyLoaded(program: Node, runtimes: ReadonlySet<string>): Uses {
  const { functions, namespaces } = deviceOpeners(program, runtimes);
  const declared = new Set<string>();
  const loads: Node[] = [];
  const opens: (readonly [string, readonly Node[]])[] = [];
  const uses: (Node & { readonly name: string })[] = [];
  const wholeSources = new Set<string>();

  const visit = (node: Node): void => {
    const source = wholeSource(node);
    if (source !== undefined) wholeSources.add(source);
    if (node.type === 'ImportDeclaration' || (node.type.startsWith('Export') && node['source']))
      return;
    if (node.type === 'CallExpression') {
      const callee = node['callee'] as Node;
      const [first] = node['arguments'] as readonly Node[];
      const member = memberName(callee);
      const space = callee['object'];
      if (member === 'load' && isIdentifier(first)) loads.push(first);
      if (isIdentifier(callee) && functions.has(callee.name))
        opens.push([callee.name, programsOf(first)]);
      if (member === 'createDevice' && isIdentifier(space) && namespaces.has(space.name))
        opens.push([space.name, programsOf(first)]);
    }
    for (const [key, child] of childrenOf(node)) {
      if (DECLARING[node.type]?.includes(key))
        for (const name of namesIn(child)) declared.add(name);
      if (isPlainName(node, key)) continue;
      if (isIdentifier(child)) uses.push(child);
      visit(child);
    }
  };
  visit(program);

  const allowed = new Set([
    ...loads,
    ...opens.filter(([opener]) => !declared.has(opener)).flatMap(([, programs]) => programs),
  ]);
  const read = new Set(uses.filter((use) => !allowed.has(use)).map((use) => use.name));
  return { direct: (name) => !read.has(name), wholeSources };
}
