import { dirname, join, sep } from 'node:path';
import { ts } from '../../src/compiler/ts/api/index.js';
import { layerOrder } from './layer-policy.js';

const MAY_IMPORT = layerOrder();

const layerOf = (path: string): string => path.split('/')[0]!;

export function forbiddenImports(path: string, text: string): string[] {
  const from = layerOf(path);
  const allowed = MAY_IMPORT[from];
  if (allowed === undefined) return [];
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false);
  const found = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
    const specifier = statement.moduleSpecifier;
    if (specifier === undefined || !ts.isStringLiteral(specifier)) continue;
    if (!specifier.text.startsWith('.')) continue;
    const target = join(dirname(path), specifier.text).split(sep).join('/').replace(/\.js$/, '.ts');
    const to = layerOf(target);
    if (to === from || target.startsWith('..') || !target.includes('/')) continue;
    if (!allowed.includes(to)) found.add(`${path} -> ${target}`);
  }
  return [...found];
}
