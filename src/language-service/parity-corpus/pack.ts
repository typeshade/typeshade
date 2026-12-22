interface TokenLike {
  readonly line: number;
  readonly character: number;
  readonly length: number;
  readonly type: string;
  readonly modifiers: readonly string[];
}

const isToken = (value: unknown): value is TokenLike => {
  if (typeof value !== 'object' || value === null) return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.line === 'number' &&
    typeof t.character === 'number' &&
    typeof t.length === 'number' &&
    typeof t.type === 'string' &&
    Array.isArray(t.modifiers) &&
    Object.keys(t).length === 5
  );
};

export function packSemanticTokens(value: unknown): unknown {
  if (!Array.isArray(value) || !value.every(isToken)) return value;
  return value
    .map((t) => `${t.line} ${t.character} ${t.length} ${t.type} ${t.modifiers.join(',')}`)
    .join('\n');
}

export interface ItemList {
  readonly items: readonly string[];
}

const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function splitItems(value: unknown, intern: (item: unknown) => string): unknown {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isObject)) return value;
  return { items: value.map(intern) } satisfies ItemList;
}

export function joinItems(value: unknown, table: Readonly<Record<string, unknown>>): unknown {
  if (!isObject(value) || Object.keys(value).join() !== 'items') return value;
  const { items } = value as ItemList;
  return items.map((key) => table[key]);
}

export function resolveAnswer(ref: unknown, table: Readonly<Record<string, unknown>>): unknown {
  return typeof ref === 'string' ? joinItems(table[ref], table) : joinItems(ref, table);
}
