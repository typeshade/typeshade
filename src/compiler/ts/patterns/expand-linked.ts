import { ScriptKind } from 'typescript/ast';
import type { LinkedProgram } from '../link/types.js';
import { parseSourceFile } from '../program/source-file.js';
import type { VariableDeclaration } from 'typescript/ast';
import { identifiersIn } from '../link/identifiers.js';
import { keyOf, type Places } from './by-parts.js';
import { boundNames } from './bound-names.js';
import type { Text } from './pattern-reads.js';
import { expandPatterns, holdsPattern, type Span } from './expanded-text.js';

const KEY_BEFORE = /"([^"]+)":\s*$/;

function objectsReadBy({ initializer }: VariableDeclaration, linked: LinkedProgram): Span[] {
  const read = new Set(initializer && identifiersIn(initializer).map((id) => id.text));
  return linked.objects
    .filter(({ from, to }) => {
      const name = /^const (\w+) =/.exec(linked.source.slice(from, to))?.[1];
      return name !== undefined && read.has(name);
    })
    .map(({ from, to }) => ({ start: from, end: to }));
}

export const linkedPlaces = (linked: LinkedProgram): Places => ({
  originOf(start, end) {
    const at = linked.map(start, end);
    return at && { fileName: at.file.name, start: at.start };
  },
  spansOf: (decl) => [{ start: decl.getStart(), end: decl.end }, ...objectsReadBy(decl, linked)],
  read: linked.byParts,
});

export function withPatternsExpanded(linked: LinkedProgram): LinkedProgram {
  if (linked.fatal || !linked.files.some((f) => f.kept && holdsPattern(f.sourceFile)))
    return linked;
  const sourceFile = parseSourceFile(linked.fileName, linked.source, ScriptKind.TS);
  const expanded = expandPatterns(sourceFile, (decl) =>
    linked.byParts.has(keyOf(decl.name, linkedPlaces(linked)) ?? ''),
  );
  if (expanded === undefined) return linked;
  const textOf = (start: number, end: number): string => {
    const at = linked.map(start, end);
    const text = at?.file.sourceFile.text.slice(at.start, at.end);
    return (text ?? linked.source.slice(start, end)).replace(/\s+/g, ' ');
  };
  const memberOfModule = (start: number, end: number): string | undefined => {
    const [inside, before] = [linked.map(start, end), linked.map(start - 1, start)];
    const isInserted = before !== undefined && inside?.start === before.start;
    const key = isInserted ? KEY_BEFORE.exec(linked.source.slice(0, start))?.[1] : undefined;
    return key === undefined ? undefined : `${textOf(start, end)}.${key}`;
  };
  const names = new Map(linked.made.names);
  const readText = (part: Text): string => {
    if ('text' in part) return names.get(part.text)?.value ?? part.text;
    const [start, end] = [part.node.getStart(), part.node.end];
    return linked.made.textOf(start, end) ?? textOf(start, end);
  };
  for (const { name, of, value, positions } of expanded.hidden) {
    const [only, ...others] = boundNames(of);
    const isOneName = only !== undefined && others.length === 0;
    const text = isOneName ? only : textOf(of.getStart(), of.end);
    names.set(name, { text, value: value.map(readText).join(''), positions });
  }
  return withPatternsExpanded({
    ...linked,
    source: expanded.text,
    made: {
      names,
      covers(start, end) {
        const inner = expanded.map(start, end);
        return expanded.isMade(start, end) || linked.made.covers(inner.start, inner.end);
      },
      textOf(start, end) {
        const parts = expanded.partsOf(start, end);
        const written = parts.map((part) =>
          'text' in part
            ? (names.get(part.text)?.[part.declares ? 'text' : 'value'] ?? part.text)
            : (linked.made.textOf(part.start, part.end) ?? memberOfModule(part.start, part.end)),
        );
        if (parts.length === 1) return written[0];
        return parts
          .map((part, i) => written[i] ?? ('start' in part ? textOf(part.start, part.end) : ''))
          .join('');
      },
    },
    map(start, end) {
      const at = expanded.map(start, end);
      return linked.map(at.start, at.end);
    },
    objects: linked.objects.map((o) => ({
      ...o,
      from: expanded.moved(o.from),
      to: expanded.moved(o.to),
    })),
    reserved: linked.reserved.map((r) => ({ ...r, at: expanded.moved(r.at) })),
  });
}
