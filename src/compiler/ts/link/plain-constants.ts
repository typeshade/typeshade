import { GLSL_ES300_RESERVED, WGSL_RESERVED } from '../../../core/reserved-words.js';
import type { NameBook } from './emitted-names.js';
import type { KeptUnits } from './keep-units.js';
import type { Read } from './plain/sentences.js';
import type { Value } from './plain/values.js';
import type { PlacedPart } from './plain/pattern-literal.js';
import type { PlacedUse, PlainUses } from './plain-uses.js';
import { withShorthandKey } from './patterns-over.js';
import { topStatementOf } from './statements.js';
import type { Edit, ProgramFile } from './types.js';
import type { Node, Statement } from 'typescript/ast';

export interface PlainConstant {
  readonly file: ProgramFile;
  readonly text: string;
  readonly anchor: { readonly start: number; readonly end: number };
  readonly name: string;
  readonly read: Read;
  readonly written: string;
  readonly value: Value;
  readonly object?: { readonly start: number; readonly end: number };
}

export interface PlacedPlain {
  readonly edits: ReadonlyMap<ProgramFile, readonly Edit[]>;
  readonly constants: readonly PlainConstant[];
}

const spanOf = (file: ProgramFile, node: Node): { start: number; end: number } => ({
  start: node.getStart(file.sf),
  end: node.getEnd(),
});

function writtenAs({ binding }: PlacedUse, { read }: PlacedPart): string {
  const alias = binding.alias.text;
  return binding.namespace
    ? `${alias}.${read.shown}`
    : `${alias}${read.shown.slice(binding.imported.length)}`;
}

function freshName(
  use: PlacedUse,
  part: PlacedPart,
  book: NameBook,
  written: ReadonlySet<string>,
  globals: KeptUnits['globals'],
): string {
  const alias = use.binding.alias.text;
  const candidate = [alias, ...part.keys].join('_').replace(/[^A-Za-z0-9_]/g, '_');
  const taken =
    book.isTaken(candidate) ||
    (candidate !== alias && written.has(candidate)) ||
    WGSL_RESERVED.has(candidate) ||
    GLSL_ES300_RESERVED.has(candidate) ||
    [...globals].some(([file, names]) => file !== use.file && names.has(candidate));
  return taken ? book.fresh(use.file, candidate) : candidate;
}

export function placePlain(
  uses: PlainUses,
  book: NameBook,
  written: ReadonlySet<string>,
  globals: KeptUnits['globals'],
  carried: (file: ProgramFile, statement: Statement) => boolean,
): PlacedPlain {
  const edits = new Map([...uses.edits].map(([file, list]) => [file, [...list]]));
  const names = new Map<string, string>();
  const constants: PlainConstant[] = [];
  const nameOf = (use: PlacedUse, part: PlacedPart): string => {
    const { file, node, binding } = use;
    const key = JSON.stringify([file.name, binding.alias.text, part.keys]);
    const known = names.get(key);
    if (known !== undefined) return known;
    const name = freshName(use, part, book, written, globals);
    book.reserve(name);
    names.set(key, name);
    constants.push({
      file,
      text: `const ${name} = ${part.text};`,
      anchor: { start: binding.alias.getStart(file.sf), end: binding.alias.getEnd() },
      name,
      read: part.read,
      written: writtenAs(use, part),
      value: part.value,
      ...(part.object ? { object: spanOf(file, node) } : {}),
    });
    return name;
  };
  for (const use of uses.placed) {
    const { file, node, pieces } = use;
    const statement = topStatementOf(node);
    if (statement === undefined || !carried(file, statement)) continue;
    const text = pieces.map((p) => (typeof p === 'string' ? p : nameOf(use, p))).join('');
    const list = edits.get(file) ?? [];
    list.push({ ...spanOf(file, node), text: withShorthandKey(node, text) });
    edits.set(file, list);
  }
  return { edits, constants };
}
