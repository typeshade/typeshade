export interface AnchorSources {
  readonly functionNames: readonly string[];
  readonly functionIds: ReadonlyMap<string, string>;
  readonly typeNames: readonly string[];
  readonly attributeNames: readonly string[];
  readonly builtinValueNames: readonly string[];
}

export interface Anchors {
  readonly functions: Record<string, string>;
  readonly types: Record<string, string>;
  readonly attributes: Record<string, string>;
  readonly builtinValues: Record<string, string>;
}

function headingIds(lines: readonly string[], suffix: string): Map<string, string> {
  const ids = new Map<string, string>();
  const heading = new RegExp(`^#{2,6} \`(\\w+)\`[^#]*#{2,6} \\{#([\\w-]+${suffix})\\}\\s*$`);
  for (const line of lines) {
    const m = heading.exec(line);
    if (m !== null && !ids.has(m[1] ?? '')) ids.set(m[1] ?? '', m[2] ?? '');
  }
  return ids;
}

function typeSection(lines: readonly string[], name: string): string | undefined {
  const start = lines.findIndex((l) => /^# .*\{#types\}\s*$/.test(l));
  let end = lines.findIndex((l, i) => i > start && /^# /.test(l));
  if (end < 0) end = lines.length;
  const vector = /^vec[234]$/.test(name) ? 'vec\\*N\\*&lt;|vec\\*N\\*<' : null;
  const matrix = /^mat[234]x[234]$/.test(name) ? 'mat\\|C\\|x\\|R\\|&lt;' : null;
  const patterns = [
    `<dfn[^>]*>\`?${name}\`?</dfn>`,
    ...(vector === null ? [] : [`<td[^>]*>\\s*(?:${vector})`]),
    ...(matrix === null ? [] : [`<td[^>]*>\\s*${matrix}`]),
    `<td[^>]*>\\s*${name}&lt;`,
  ];
  for (const pattern of patterns) {
    const found = new RegExp(pattern);
    for (let i = start; i < end; i++) {
      if (!found.test(lines[i] ?? '')) continue;
      for (let j = i; j >= start; j--) {
        const heading = /^#{1,6} (.*) #{1,6} \{#([\w-]+)\}\s*$/.exec(lines[j] ?? '');
        if (heading === null) continue;
        if (/\bTypes?\b/.test(heading[1] ?? '') && heading[2] !== 'types') return heading[2];
        break;
      }
    }
  }
  return undefined;
}

function sorted(entries: Iterable<readonly [string, string]>): Record<string, string> {
  return Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export function readAnchors(lines: readonly string[], sources: AnchorSources): Anchors {
  const attributeIds = headingIds(lines, '-attr');
  const valueIds = headingIds(lines, '-builtin-value');
  const missing: string[] = [];
  const pick = (
    kind: string,
    names: readonly string[],
    ids: ReadonlyMap<string, string>,
  ): [string, string][] =>
    names.flatMap((name) => {
      const id = ids.get(name);
      if (id === undefined) {
        missing.push(`${kind} ${name}`);
        return [];
      }
      return [[name, id] as [string, string]];
    });
  const functions = pick('function', sources.functionNames, sources.functionIds);
  const attributes = pick('attribute', sources.attributeNames, attributeIds);
  const builtinValues = pick('built-in value', sources.builtinValueNames, valueIds);
  const types = sources.typeNames.flatMap((name) => {
    const id = typeSection(lines, name);
    if (id === undefined) {
      missing.push(`type ${name}`);
      return [];
    }
    return [[name, id] as [string, string]];
  });
  if (missing.length > 0) throw new Error(`no section found for: ${missing.join(', ')}`);
  return {
    functions: sorted(functions),
    types: sorted(types),
    attributes: sorted(attributes),
    builtinValues: sorted(builtinValues),
  };
}
