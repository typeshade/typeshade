import { GLSL_ES300_RESERVED, WGSL_RESERVED } from '../../../core/reserved-words.js';
import type { NameBook } from './emitted-names.js';
import type { KeptUnits } from './keep-units.js';
import type { Read } from './plain/sentences.js';
import type { Value } from './plain/values.js';
import type { PlacedUse, PlainUses } from './plain-uses.js';
import { topStatementOf } from './statements.js';
import type { Edit, ProgramFile } from './types.js';
import type { Node, Statement } from 'typescript/ast';
import { isShorthandPropertyAssignment } from 'typescript/ast/is';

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

function writtenAs({ binding, read }: PlacedUse): string {
  const alias = binding.alias.text;
  return binding.namespace
    ? `${alias}.${read.shown}`
    : `${alias}${read.shown.slice(binding.imported.length)}`;
}

function freshName(
  use: PlacedUse,
  book: NameBook,
  written: ReadonlySet<string>,
  globals: KeptUnits['globals'],
): string {
  const alias = use.binding.alias.text;
  const candidate = [alias, ...use.keys].join('_').replace(/[^A-Za-z0-9_]/g, '_');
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
  for (const use of uses.placed) {
    const { file, node, binding, keys, text, read, object, value } = use;
    const statement = topStatementOf(node);
    if (statement === undefined || !carried(file, statement)) continue;
    const key = JSON.stringify([file.name, binding.alias.text, keys]);
    let name = names.get(key);
    if (name === undefined) {
      name = freshName(use, book, written, globals);
      book.reserve(name);
      names.set(key, name);
      constants.push({
        file,
        text: `const ${name} = ${text};`,
        anchor: { start: binding.alias.getStart(file.sf), end: binding.alias.getEnd() },
        name,
        read,
        written: writtenAs(use),
        value,
        ...(object ? { object: spanOf(file, node) } : {}),
      });
    }
    const list = edits.get(file) ?? [];
    const replacement = isShorthandPropertyAssignment(node.parent)
      ? `${node.getText(file.sf)}: ${name}`
      : name;
    list.push({ ...spanOf(file, node), text: replacement });
    edits.set(file, list);
  }
  return { edits, constants };
}
