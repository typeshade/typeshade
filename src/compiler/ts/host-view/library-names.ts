import type { Identifier, Node } from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import { ScriptKind } from 'typescript/ast';
import type { FaceExport } from '../host-face-contracts.js';
import { parseSourceFile } from '../program/source-file.js';
import { HANDLE_TYPE_NAMES, SUPPORTED_TYPE_NAMES } from '../type-map.js';

const FAMILY_NAMES: readonly string[] = [
  ...SUPPORTED_TYPE_NAMES.filter((n) => !HANDLE_TYPE_NAMES.has(n)),
  'array',
];
const STANDARD_NAMES: ReadonlySet<string> = new Set(['Map', 'Set', 'Record']);
const RUNTIME_NAMES = ['Texture', 'Uniform', 'Buffer'] as const;
const HIDING_NAMES: ReadonlySet<string> = new Set([
  ...FAMILY_NAMES,
  ...STANDARD_NAMES,
  ...RUNTIME_NAMES,
]);

const FILE_MARK = '$declared';

const declaresType = (e: FaceExport): boolean =>
  e.kind === 'struct' ||
  e.kind === 'alias' ||
  e.kind === 'class' ||
  e.kind === 'enum' ||
  e.kind === 'shape';

export const viewName = (name: string): string =>
  HIDING_NAMES.has(name) ? `${name}${FILE_MARK}` : name;

export const withoutViewMarks = (type: string): string => type.replaceAll(FILE_MARK, '');

export interface NamedView {
  readonly imports: readonly string[];
  readonly body: string;
}

export function nameLibraryTypes(
  body: string,
  exports: readonly FaceExport[],
  runtime: string,
): NamedView {
  const sf = parseSourceFile('view.ts', body, ScriptKind.TS);
  const used = new Set<string>();
  const written = new Set<string>();
  const marked: Identifier[] = [];
  const library: Identifier[] = [];
  const visit = (n: Node): void => {
    if (isIdentifier(n)) {
      written.add(n.text);
      if (n.text.endsWith(FILE_MARK)) marked.push(n);
    }
    if (isTypeReferenceNode(n) && isIdentifier(n.typeName)) {
      used.add(n.typeName.text);
      library.push(n.typeName);
    }
    n.forEachChild(visit);
  };
  visit(sf);
  const hidden = new Set(exports.filter(declaresType).map((e) => e.name));
  const aliases = new Map<string, string>();
  for (const name of hidden) {
    if (!used.has(name) || !HIDING_NAMES.has(name)) continue;
    let alias = STANDARD_NAMES.has(name) ? `globalThis.${name}` : `${name}_`;
    while (written.has(alias) || hidden.has(alias)) alias += '_';
    aliases.set(name, alias);
  }
  const edits = [
    ...marked.map((id) => ({ id, text: id.text.slice(0, -FILE_MARK.length) })),
    ...library.flatMap((id) => {
      const text = aliases.get(id.text);
      return text === undefined ? [] : [{ id, text }];
    }),
  ].sort((a, b) => b.id.getStart(sf) - a.id.getStart(sf));
  let out = body;
  for (const { id, text } of edits)
    out = out.slice(0, id.getStart(sf)) + text + out.slice(id.getEnd());
  const from = JSON.stringify(runtime);
  const imported = (n: string): string => {
    const alias = aliases.get(n);
    return alias === undefined ? n : `${n} as ${alias}`;
  };
  const family = FAMILY_NAMES.filter((n) => used.has(n)).map(imported);
  return {
    body: out,
    imports: [
      ...(family.length > 0 ? [`import type { ${family.join(', ')} } from ${from};`] : []),
      `import type { Pack } from ${from};`,
      ...RUNTIME_NAMES.flatMap((n) =>
        used.has(n) ? [`import type { ${imported(n)} } from ${from};`] : [],
      ),
    ],
  };
}
