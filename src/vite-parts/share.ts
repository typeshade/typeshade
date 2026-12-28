export function sharingGroups(
  entries: readonly string[],
  importsOf: (id: string) => readonly string[],
  shares: (id: string) => boolean,
): readonly (readonly string[])[] {
  const above = new Map<string, string>();
  const rootOf = (entry: string): string => {
    const parent = above.get(entry);
    if (parent === undefined) return entry;
    const root = rootOf(parent);
    above.set(entry, root);
    return root;
  };
  const claimedBy = new Map<string, string>();
  const passedBy = new Map<string, Set<string>>();
  for (const entry of entries) {
    const walk = [entry];
    const passed = new Set<string>();
    passedBy.set(entry, passed);
    for (const id of walk) {
      if (!shares(id)) {
        if (passed.has(id)) continue;
        passed.add(id);
        walk.push(...importsOf(id));
        continue;
      }
      const other = claimedBy.get(id);
      if (other === undefined) {
        claimedBy.set(id, entry);
        walk.push(...importsOf(id));
      } else if (rootOf(other) !== rootOf(entry)) above.set(rootOf(entry), rootOf(other));
    }
  }
  const groups = new Map<string, Set<string>>();
  const groupOf = (entry: string): Set<string> => {
    const root = rootOf(entry);
    const group = groups.get(root) ?? new Set();
    groups.set(root, group);
    return group;
  };
  for (const [id, entry] of claimedBy) groupOf(entry).add(id);
  for (const [entry, passed] of passedBy) for (const id of passed) groupOf(entry).add(id);
  return [...groups.values()].map((group) => [...group]);
}
