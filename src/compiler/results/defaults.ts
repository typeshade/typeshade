import type { Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isFunctionExpression,
  isIdentifier,
  isModuleDeclaration,
  isParameterDeclaration,
  isPropertyDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../core/ir/index.js';
import { shownNameOf } from '../../core/ir/shown-name.js';
import { sourceSpanOf } from '../../core/ir/span.js';
import { parseSourceFile } from '../ts/program/source-file.js';
import type { Sources } from './linked-names.js';
import type { Declarations } from './names.js';

const TOKEN =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(0[xXbBoO][\da-fA-F_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)|([$A-Za-z_\u0080-\uffff][$\w\u0080-\uffff]*)|(\S)/g;

interface Written {
  readonly text: string;
  readonly names: readonly string[];
}

function writtenAs(source: string): Written {
  const out: string[] = [];
  const names: string[] = [];
  for (const [, quoted, numeral, word, mark] of source.matchAll(TOKEN)) {
    const token =
      numeral === undefined ? (quoted ?? word ?? mark) : String(Number(numeral.replace(/_/g, '')));
    if (token === undefined) continue;
    if (word !== undefined) names.push(out.at(-1) === '.' ? `${String(out.at(-2))}.${word}` : word);
    out.push(token);
  }
  return { text: out.join(' '), names };
}

function constantsOf(files: readonly SourceFile[]): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>();
  for (const file of files) {
    const add = (name: string, value: Node): void => {
      out.set(name, [...(out.get(name) ?? []), value.getText(file)]);
    };
    const visit = (n: Node, namespace: string): void => {
      if (isVariableStatement(n))
        for (const d of n.declarationList.declarations)
          if (isIdentifier(d.name) && d.initializer !== undefined) {
            add(d.name.text, d.initializer);
            if (namespace !== '') add(`${namespace}.${d.name.text}`, d.initializer);
          }
      if (isClassLikeDeclaration(n) && n.name !== undefined)
        for (const m of n.members)
          if (isPropertyDeclaration(m) && m.initializer !== undefined)
            add(`${n.name.getText(file)}.${m.name.getText(file)}`, m.initializer);
      if (isModuleDeclaration(n)) n.body?.forEachChild((c) => visit(c, n.name.getText(file)));
    };
    file.forEachChild((c) => visit(c, ''));
  }
  return out;
}

function parametersOf(n: Node): readonly Node[] {
  const own = isPropertyDeclaration(n) ? n.initializer : n;
  if (own === undefined) return [];
  if (isPropertyDeclaration(n) && !isArrowFunction(own) && !isFunctionExpression(own)) return [];
  return (own as { readonly parameters?: readonly Node[] }).parameters ?? [];
}

export function defaultsIn(
  sources: Sources,
  { at }: Declarations,
): (f: FuncDecl, written: FuncDecl) => Readonly<Record<string, string>> {
  const files = new Map([...sources].map(([path, text]) => [path, parseSourceFile(path, text)]));
  const constants = constantsOf([...files.values()]);
  const whole = (source: string): string => {
    const own = writtenAs(source);
    const parts = [own.text];
    const queue = [...own.names];
    const seen = new Set<string>();
    for (const name of queue) {
      if (seen.has(name)) continue;
      seen.add(name);
      for (const value of constants.get(name) ?? []) {
        const found = writtenAs(value);
        parts.push(`${name} = ${found.text}`);
        queue.push(...found.names);
      }
    }
    return parts.join(' ; ');
  };
  return (f, written) => {
    const span = sourceSpanOf(f);
    const file = span === undefined ? undefined : files.get(span.file);
    const node = file === undefined ? undefined : at(file, span!);
    if (node === undefined) return {};
    const out: Record<string, string> = {};
    for (const p of parametersOf(node)) {
      if (!isParameterDeclaration(p) || p.initializer === undefined || !isIdentifier(p.name))
        continue;
      const name = p.name.text;
      const index = f.params.findIndex((own) => shownNameOf(own) === name);
      if (index >= 0) out[written.params[index]!.name] = whole(p.initializer.getText(file));
    }
    return out;
  };
}
