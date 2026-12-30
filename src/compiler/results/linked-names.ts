import type { Node } from 'typescript/ast';
import { isIdentifier, isModuleDeclaration, isVariableStatement } from 'typescript/ast/is';
import { stemOf } from '../ts/link/generated-names.js';
import { fromHome } from '../pairing.js';
import { parseSourceFile } from '../ts/program/source-file.js';

export type Sources = ReadonlyMap<string, string>;

function declaredIn(path: string, text: string): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (n: Node): void => {
    if (isVariableStatement(n))
      for (const d of n.declarationList.declarations)
        if (isIdentifier(d.name)) out.add(d.name.text);
    if (isModuleDeclaration(n)) n.body?.forEachChild(visit);
  };
  parseSourceFile(path, text).forEachChild(visit);
  return out;
}

export function sharedKeys(home: string, sources: Sources): (emitted: string) => string {
  const own = sources.get(home);
  const homeNames = own === undefined ? new Set<string>() : declaredIn(home, own);
  const others = [...sources]
    .filter(([path, text]) => path !== home && text !== '')
    .map(([path, text]) => ({
      file: fromHome(home, { file: path }),
      stem: stemOf({ name: path, pkg: undefined }),
      names: declaredIn(path, text),
    }));
  return (emitted) => {
    if (homeNames.has(emitted)) return emitted;
    const plain = others.find((o) => o.names.has(emitted));
    if (plain !== undefined) return `${emitted}{${plain.file}}`;
    for (const { file, stem, names } of others) {
      if (!emitted.startsWith(`${stem}_`)) continue;
      const rest = emitted.slice(stem.length + 1);
      const found = names.has(rest) ? rest : rest.replace(/_\d+$/, '');
      if (names.has(found)) return `${found}{${file}}`;
    }
    return emitted;
  };
}

export const rootOf = (label: string): string => /^[^.[\s#?{]*(\{[^}]*\})?/.exec(label)![0];

export const plainName = (label: string): string => label.replace(/\{[^}]*\}/g, '');

export const fileSaid = (label: string): string => label.replace(/\{([^}]*)\}/g, ' of $1');
