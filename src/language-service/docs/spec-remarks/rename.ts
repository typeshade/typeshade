const CODE_REGION = /```[\s\S]*?```|`[^`\n]+`/g;
const IDENTIFIER = /(?<![\w.])[A-Za-z_]\w*/g;

export type NameMap = ReadonlyMap<string, string>;

export function nameMapOf(
  specNames: readonly string[],
  declaredNames: readonly string[],
): NameMap | undefined {
  const map = new Map<string, string>();
  for (const [i, source] of specNames.entries()) {
    const target = declaredNames[i];
    if (target === undefined) return undefined;
    map.set(source, target);
  }
  return map;
}

export function renameCodeSpans(text: string, map: NameMap): string {
  return text.replace(CODE_REGION, (region) =>
    region.replace(IDENTIFIER, (word) => map.get(word) ?? word),
  );
}

export function identifiersInCode(text: string): ReadonlySet<string> {
  const out = new Set<string>();
  for (const region of text.match(CODE_REGION) ?? [])
    for (const word of region.match(IDENTIFIER) ?? []) out.add(word);
  return out;
}

export function collidingTargets(texts: readonly string[], map: NameMap): readonly string[] {
  const present = new Set(texts.flatMap((text) => [...identifiersInCode(text)]));
  const targets = new Set(map.values());
  const sources = new Set(map.keys());
  const collisions = [...targets].filter((target) => present.has(target) && !sources.has(target));
  const merged = [...map.values()].filter((target, i, all) => all.indexOf(target) !== i);
  return [...new Set([...collisions, ...merged])];
}
