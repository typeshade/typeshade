import { ts } from '../compiler/ts/api/index.js';
import { mulberry32 } from '../core/testing/random-ir.js';

export const MUTATION_KINDS = [
  'type-swap',
  'arg-drop',
  'arg-duplicate',
  'operator-swap',
  'literal-boundary',
  'stage-drop',
  'stage-swap',
] as const;

export type MutationKind = (typeof MUTATION_KINDS)[number];

export interface Mutation {
  readonly source: string;
  readonly kind: MutationKind;
  readonly description: string;
  readonly line: number;
  readonly before: string;
  readonly after: string;
}

interface Site {
  readonly kind: MutationKind;
  readonly start: number;
  readonly end: number;
  readonly replacements: readonly string[];
}

const TYPE_SWAPS: Readonly<Record<string, readonly string[]>> = {
  vec2: ['vec3', 'vec4'],
  vec3: ['vec2', 'vec4'],
  vec4: ['vec3', 'vec2'],
  f32: ['u32', 'i32'],
  u32: ['f32', 'i32'],
  i32: ['f32', 'u32'],
  bool: ['f32', 'u32'],
};

const OPERATOR_SWAPS: Readonly<Record<string, readonly string[]>> = {
  '*': ['%', '+', '/'],
  '+': ['-', '*'],
  '-': ['+', '*'],
  '/': ['*', '%'],
  '%': ['*', '/'],
  '<': ['==', '>', '<='],
  '>': ['<', '>='],
  '<=': ['<', '>='],
  '>=': ['>', '<='],
  '===': ['!=='],
  '!==': ['==='],
  '&&': ['||'],
  '||': ['&&'],
};

const BOUNDARY_LITERALS = ['0', '(-1)', '4294967296', '0.5', '1e40', '2147483648'] as const;

const STAGE_SWAPS: Readonly<Record<string, string>> = {
  vertex: 'fragment',
  fragment: 'vertex',
  compute: 'fragment',
};

function sitesOf(sourceFile: ts.SourceFile): Site[] {
  const sites: Site[] = [];
  const visit = (node: ts.Node): void => {
    collect(node, sourceFile, sites);
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return sites;
}

function collect(node: ts.Node, sourceFile: ts.SourceFile, sites: Site[]): void {
  const start = node.getStart(sourceFile);
  if (ts.isIdentifier(node) && node.text in TYPE_SWAPS && isTypeSite(node)) {
    sites.push({ kind: 'type-swap', start, end: node.end, replacements: TYPE_SWAPS[node.text]! });
  } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
    node.arguments.forEach((arg, i) => {
      const argStart = arg.getStart(sourceFile);
      const next = node.arguments[i + 1];
      const dropEnd = next === undefined ? arg.end : next.getStart(sourceFile);
      const dropStart = next === undefined && i > 0 ? node.arguments[i - 1]!.end : argStart;
      sites.push({ kind: 'arg-drop', start: dropStart, end: dropEnd, replacements: [''] });
      const text = sourceFile.text.slice(argStart, arg.end);
      sites.push({
        kind: 'arg-duplicate',
        start: argStart,
        end: arg.end,
        replacements: [`${text}, ${text}`],
      });
    });
  } else if (ts.isBinaryExpression(node)) {
    const operator = node.operatorToken;
    const options = OPERATOR_SWAPS[operator.getText(sourceFile)];
    if (options !== undefined) {
      sites.push({
        kind: 'operator-swap',
        start: operator.getStart(sourceFile),
        end: operator.end,
        replacements: options,
      });
    }
  } else if (ts.isNumericLiteral(node)) {
    const own = sourceFile.text.slice(start, node.end);
    sites.push({
      kind: 'literal-boundary',
      start,
      end: node.end,
      replacements: BOUNDARY_LITERALS.filter((literal) => literal !== own),
    });
  } else if (ts.isDecorator(node)) {
    const callee = ts.isCallExpression(node.expression) ? node.expression.expression : null;
    const name = ts.isIdentifier(node.expression)
      ? node.expression.text
      : callee !== null && ts.isIdentifier(callee)
        ? callee.text
        : '';
    if (name in STAGE_SWAPS) {
      sites.push({ kind: 'stage-drop', start, end: node.end, replacements: [''] });
      sites.push({
        kind: 'stage-swap',
        start,
        end: node.end,
        replacements: [`@${STAGE_SWAPS[name]!}`],
      });
    }
  }
}

function isTypeSite(identifier: ts.Identifier): boolean {
  const parent = identifier.parent;
  if (parent === undefined) return false;
  if (ts.isTypeReferenceNode(parent)) return parent.typeName === identifier;
  return ts.isCallExpression(parent) && parent.expression === identifier;
}

function lineAt(text: string, offset: number): { line: number; text: string } {
  const before = text.slice(0, offset);
  const line = before.split('\n').length;
  const from = before.lastIndexOf('\n') + 1;
  const to = text.indexOf('\n', offset);
  return { line, text: text.slice(from, to < 0 ? text.length : to) };
}

export function mutationKindsOf(source: string): readonly MutationKind[] {
  const sourceFile = ts.createSourceFile('a.shade.ts', source, ts.ScriptTarget.Latest, true);
  const found = new Set(sitesOf(sourceFile).map((site) => site.kind));
  return MUTATION_KINDS.filter((kind) => found.has(kind));
}

export function mutate(source: string, seed: number, only?: MutationKind): Mutation | undefined {
  const sourceFile = ts.createSourceFile('a.shade.ts', source, ts.ScriptTarget.Latest, true);
  const sites = sitesOf(sourceFile);
  const kinds = MUTATION_KINDS.filter(
    (k) => (only === undefined || k === only) && sites.some((site) => site.kind === k),
  );
  if (kinds.length === 0) return undefined;
  const random = mulberry32(seed);
  const kind = kinds[Math.floor(random() * kinds.length)]!;
  const ofKind = sites.filter((site) => site.kind === kind);
  const site = ofKind[Math.floor(random() * ofKind.length)]!;
  const replacement = site.replacements[Math.floor(random() * site.replacements.length)]!;
  const mutated = source.slice(0, site.start) + replacement + source.slice(site.end);
  const original = lineAt(source, site.start);
  const changed = lineAt(mutated, site.start);
  return {
    source: mutated,
    kind,
    description: `${kind} at line ${original.line}: "${source.slice(site.start, site.end)}" -> "${replacement}"`,
    line: original.line,
    before: original.text,
    after: changed.text,
  };
}
