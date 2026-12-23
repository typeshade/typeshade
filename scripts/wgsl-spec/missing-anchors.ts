const ID = /\sid=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

export function idsOf(html: string): ReadonlySet<string> {
  return new Set([...html.matchAll(ID)].map((match) => match[1] ?? match[2] ?? match[3]!));
}

export interface MissingAnchor {
  readonly table: string;
  readonly name: string;
  readonly anchor: string;
}

export function missingAnchors(
  html: string,
  tables: Readonly<Record<string, Readonly<Record<string, string>>>>,
): readonly MissingAnchor[] {
  const ids = idsOf(html);
  return Object.entries(tables).flatMap(([table, anchors]) =>
    Object.entries(anchors)
      .filter(([, anchor]) => !ids.has(anchor))
      .map(([name, anchor]) => ({ table, name, anchor })),
  );
}
