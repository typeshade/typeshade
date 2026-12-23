import { GLSL_ES300_RESERVED, WGSL_RESERVED } from '../../../core/reserved-words.js';
import type { NameBook } from './emitted-names.js';
import type { KeptUnits } from './keep-units.js';
import type { ListUse, PlainUses } from './plain-uses.js';
import { topStatementOf } from './statements.js';
import type { Edit, ProgramFile } from './types.js';
import type { Statement } from 'typescript/ast';

export interface PlainConstant {
  readonly file: ProgramFile;
  readonly text: string;
  readonly anchor: { readonly start: number; readonly end: number };
}

export interface PlacedPlain {
  readonly edits: ReadonlyMap<ProgramFile, readonly Edit[]>;
  readonly constants: readonly PlainConstant[];
}

function freshName(
  use: ListUse,
  book: NameBook,
  written: ReadonlySet<string>,
  globals: KeptUnits['globals'],
): string {
  const alias = use.binding.alias.text;
  const candidate = use.binding.namespace
    ? `${alias}_${use.path.replace(/[^A-Za-z0-9_]/g, '_')}`
    : `${alias}${use.path.slice(use.binding.imported.length).replace(/[^A-Za-z0-9_]/g, '_')}`;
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
  for (const use of uses.lists) {
    const { file, node, binding, path, text } = use;
    const statement = topStatementOf(node);
    if (statement === undefined || !carried(file, statement)) continue;
    const key = `${file.name}\0${binding.alias.text}\0${path}`;
    let name = names.get(key);
    if (name === undefined) {
      name = freshName(use, book, written, globals);
      book.reserve(name);
      names.set(key, name);
      constants.push({
        file,
        text: `const ${name} = ${text};`,
        anchor: { start: binding.alias.getStart(file.sf), end: binding.alias.getEnd() },
      });
    }
    const list = edits.get(file) ?? [];
    list.push({ start: node.getStart(file.sf), end: node.getEnd(), text: name });
    edits.set(file, list);
  }
  return { edits, constants };
}
