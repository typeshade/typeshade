import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ts } from '../../src/compiler/ts/api/index.js';

export type LayerOrder = Readonly<Record<string, readonly string[]>>;

export interface LayerPolicy {
  mayImport: LayerOrder;
  known: readonly string[];
}

export const LAYER_POLICY_PATH = 'scripts/code-shape/layer-policy.test.ts';
export const LAYER_ORDER_PATH = 'scripts/code-shape/layer-order.json';

export function parseLayerOrder(text: string): LayerOrder | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined;
  const entries = Object.entries(data);
  const listed = entries.every(
    ([, list]) => Array.isArray(list) && list.every((item) => typeof item === 'string'),
  );
  return listed ? (data as LayerOrder) : undefined;
}

export function layerOrder(): LayerOrder {
  const path = fileURLToPath(new URL('./layer-order.json', import.meta.url));
  const order = parseLayerOrder(readFileSync(path, 'utf8'));
  if (order === undefined) throw new Error(`${LAYER_ORDER_PATH} is not a record of string lists.`);
  return order;
}

function unwrap(node: ts.Expression): ts.Expression {
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node)
  )
    return unwrap(node.expression);
  return node;
}

function initialiserOf(source: ts.SourceFile, name: string): ts.Expression | undefined {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const matches = ts.isIdentifier(declaration.name) && declaration.name.text === name;
      if (matches && declaration.initializer !== undefined) return unwrap(declaration.initializer);
    }
  }
  return undefined;
}

function stringList(node: ts.Expression | undefined): string[] | undefined {
  if (node === undefined) return undefined;
  const array = unwrap(node);
  if (!ts.isArrayLiteralExpression(array)) return undefined;
  const items: string[] = [];
  for (const element of array.elements) {
    if (!ts.isStringLiteralLike(element)) return undefined;
    items.push(element.text);
  }
  return items;
}

export function parseLayerPolicy(
  source: ts.SourceFile,
  mayImport: LayerOrder,
): LayerPolicy | undefined {
  const known = stringList(initialiserOf(source, 'KNOWN'));
  return known === undefined ? undefined : { mayImport, known };
}
