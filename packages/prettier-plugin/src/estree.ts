export interface EstreeNode {
  type: string;
  range: [number, number];
  [key: string]: unknown;
}

export interface EstreeProgram extends EstreeNode {
  body: EstreeNode[];
  comments?: EstreeNode[];
}

export interface PlacedNode {
  node: EstreeNode;
  parent: EstreeNode | undefined;
  key: string | undefined;
}

export const DECORATORS_KEY = 'typeshadeDecorators';

const SKIPPED_KEYS = new Set(['parent', 'loc', 'range', 'tokens', 'comments', DECORATORS_KEY]);

export function isEstreeNode(value: unknown): value is EstreeNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string' &&
    Array.isArray((value as { range?: unknown }).range)
  );
}

export function placedNodes(root: EstreeNode): PlacedNode[] {
  const placed: PlacedNode[] = [];
  const visit = (node: EstreeNode, parent: EstreeNode | undefined, key: string | undefined) => {
    placed.push({ node, parent, key });
    for (const [childKey, value] of Object.entries(node)) {
      if (SKIPPED_KEYS.has(childKey)) continue;
      const children = Array.isArray(value) ? value : [value];
      for (const child of children) if (isEstreeNode(child)) visit(child, node, childKey);
    }
  };
  visit(root, undefined, undefined);
  return placed;
}

export function decoratorsOf(node: unknown): EstreeNode[] | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const decorators = (node as Record<string, unknown>)[DECORATORS_KEY];
  return Array.isArray(decorators) ? (decorators as EstreeNode[]) : undefined;
}
