import type {
  Node,
  SourceFile,
  VariableDeclaration,
  VariableDeclarationList,
} from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isIdentifier, isVariableDeclarationList, isVariableStatement } from 'typescript/ast/is';
import { hasModifier } from '../link/statements.js';
import { readsOf, type Declared, type HiddenName, type Text } from './pattern-reads.js';

export interface Span {
  readonly start: number;
  readonly end: number;
}

interface Piece {
  readonly at: number;
  readonly length: number;
  readonly from: number;
  readonly anchor?: Span;
  readonly declares?: boolean;
}

export interface ExpandedText {
  readonly text: string;
  readonly hidden: readonly HiddenName[];
  map(start: number, end: number): Span;
  moved(offset: number): number;
  isMade(start: number, end: number): boolean;
  partsOf(start: number, end: number): readonly Part[];
}

type Part = Span | { readonly text: string; readonly declares: boolean };

type Expansions = ReadonlyMap<VariableDeclaration, readonly Declared[]>;

const visitLists = (node: Node, see: (list: VariableDeclarationList) => void): void => {
  if (isVariableDeclarationList(node)) see(node);
  node.forEachChild((child) => visitLists(child, see));
};

export function holdsPattern(sourceFile: SourceFile): boolean {
  let found = false;
  visitLists(sourceFile, (list) => {
    found ||= list.declarations.some((d) => !isIdentifier(d.name));
  });
  return found;
}

function namesWritten(node: Node, names: Set<string> = new Set()): ReadonlySet<string> {
  if (isIdentifier(node)) names.add(node.text);
  node.forEachChild((child) => void namesWritten(child, names));
  return names;
}

type IsByParts = (decl: VariableDeclaration) => boolean;

function expansionsIn(sourceFile: SourceFile, isByParts: IsByParts): Expansions {
  const out = new Map<VariableDeclaration, readonly Declared[]>();
  let written: ReadonlySet<string> | undefined;
  let count = 0;
  const fresh = (): string => {
    written ??= namesWritten(sourceFile);
    let name: string;
    do name = count++ === 0 ? '_d' : `_d${String(count - 1)}`;
    while (written.has(name));
    return name;
  };
  visitLists(sourceFile, (list) => {
    for (const decl of list.declarations) {
      const made = readsOf(decl, fresh, isByParts(decl));
      if (made !== undefined) out.set(decl, made);
    }
  });
  return out;
}

export const hasPatternToExpand = (sourceFile: SourceFile): boolean =>
  expansionsIn(sourceFile, () => false).size > 0;

class Writer {
  text = '';
  readonly pieces: Piece[] = [];
  private readonly lists: readonly VariableDeclarationList[];

  constructor(
    private readonly sourceFile: SourceFile,
    private readonly expansions: Expansions,
  ) {
    this.lists = [...new Set([...expansions.keys()].map((d) => d.parent))]
      .filter(isVariableDeclarationList)
      .sort((a, b) => a.pos - b.pos);
  }

  copy(from: number, to: number): void {
    let at = from;
    for (const list of this.lists) {
      const statement = isVariableStatement(list.parent) ? list.parent : undefined;
      const outer = statement ?? list;
      const start = outer.getStart(this.sourceFile);
      if (start < at || outer.end > to) continue;
      this.plain(at, start);
      this.list(list, start, outer.end);
      at = outer.end;
    }
    this.plain(at, to);
  }

  private plain(from: number, to: number): void {
    if (to <= from) return;
    this.pieces.push({ at: this.text.length, length: to - from, from });
    this.text += this.sourceFile.text.slice(from, to);
  }

  private made(text: string, anchor: Span, declares = false): void {
    const at = this.text.length;
    this.pieces.push({ at, length: text.length, from: anchor.start, anchor, declares });
    this.text += text;
  }

  private spanOf(node: Node): Span {
    return { start: node.getStart(this.sourceFile), end: node.end };
  }

  private write(part: Text): void {
    if ('node' in part) {
      const { start, end } = this.spanOf(part.node);
      this.copy(start, end);
    } else this.made(part.text, this.spanOf(part.at), part.declares);
  }

  private list(list: VariableDeclarationList, start: number, end: number): void {
    const { declarations, parent } = list;
    const first = declarations[0]!.getStart(this.sourceFile);
    const items = [...declarations].flatMap(
      (decl): readonly Declared[] => this.expansions.get(decl) ?? [{ text: [{ node: decl }] }],
    );
    if (items.length === 0) return;
    const isExported = isVariableStatement(parent) && hasModifier(parent, SyntaxKind.ExportKeyword);
    let before: Declared | undefined;
    for (const item of items) {
      const isApart = isExported && item.hidden !== undefined;
      const wasApart = isExported && before?.hidden !== undefined;
      if (before === undefined || isApart !== wasApart) {
        if (before !== undefined) this.made('; ', { start, end: first });
        if (isApart) this.made('const ', { start, end: first });
        else if (before === undefined) this.plain(start, first);
        else this.made(this.sourceFile.text.slice(start, first), { start, end: first });
      } else this.made(', ', { start, end: first });
      item.text.forEach((part) => this.write(part));
      before = item;
    }
    this.plain(declarations[declarations.length - 1]!.end, end);
  }
}

export function expandPatterns(
  sourceFile: SourceFile,
  isByParts: IsByParts,
): ExpandedText | undefined {
  const expansions = expansionsIn(sourceFile, isByParts);
  if (expansions.size === 0) return undefined;
  const writer = new Writer(sourceFile, expansions);
  writer.copy(0, sourceFile.text.length);
  const { pieces, text } = writer;
  const indexAt = (offset: number): number => {
    let low = 0;
    let high = pieces.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (pieces[middle]!.at <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  const pieceAt = (offset: number): Piece => pieces[indexAt(offset)]!;
  return {
    text,
    hidden: [...expansions.values()].flat().flatMap((d) => d.hidden ?? []),
    map(start, end) {
      const first = pieceAt(start);
      const last = end > start ? pieceAt(end - 1) : first;
      const from = first.anchor?.start ?? first.from + start - first.at;
      const to = last.anchor?.end ?? last.from + end - last.at;
      if (to >= from) return { start: from, end: to };
      return last.anchor ?? { start: from, end: from };
    },
    moved(offset) {
      const held = pieces.find(
        (p) => p.anchor === undefined && offset >= p.from && offset <= p.from + p.length,
      );
      return held === undefined ? offset : held.at + offset - held.from;
    },
    partsOf(start, end) {
      return pieces.slice(indexAt(start), indexAt(Math.max(start, end - 1)) + 1).map((p) => {
        const from = Math.max(start, p.at);
        const to = Math.min(end, p.at + p.length);
        if (p.anchor !== undefined)
          return { text: text.slice(from, to), declares: p.declares === true };
        return { start: p.from + from - p.at, end: p.from + to - p.at };
      });
    },
    isMade(start, end) {
      const last = indexAt(Math.max(start, end - 1));
      return pieces.slice(indexAt(start), last + 1).some((p) => p.anchor !== undefined);
    },
  };
}
