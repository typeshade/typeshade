import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isImportSpecifier,
  isPropertyAccessExpression,
  isStringLiteral,
} from 'typescript/ast/is';
import { parseSourceFile } from '../src/compiler/ts/program/source-file.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ROOTS = ['scripts', 'src', 'examples', 'packages'];
const LINKS = new Set(['symlink', 'symlinkSync']);
const SCRIPT = /\.(?:ts|mts|cts|js|mjs|cjs)$/;
const TEST = /\.(?:test|spec)\.[cm]?[jt]s$/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'dist') return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return SCRIPT.test(entry.name) && !TEST.test(entry.name) ? [path] : [];
  });
}

export function linksThatNeedAPrivilege(path: string, text: string): string[] {
  const found: string[] = [];
  const visit = (node: Node): void => {
    if (isCallExpression(node)) {
      const callee = node.expression;
      const name = isPropertyAccessExpression(callee) ? callee.name : callee;
      if (isIdentifier(name) && LINKS.has(name.text)) {
        const type = node.arguments[2];
        if (!type || !isStringLiteral(type) || type.text !== 'junction')
          found.push(`${path}: ${name.text}() without the type 'junction'`);
      }
    }
    if (isImportSpecifier(node) && node.propertyName && isIdentifier(node.propertyName)) {
      if (LINKS.has(node.propertyName.text))
        found.push(`${path}: ${node.propertyName.text} is imported under another name`);
    }
    node.forEachChild(visit);
  };
  visit(parseSourceFile(path, text));
  return found;
}

describe('a script makes no link that needs a privilege on Windows', () => {
  it.each(['dir', 'file'])('refuses a %s link', (type) => {
    const text = `import { symlinkSync } from 'node:fs';\nsymlinkSync('/a', '/b', '${type}');\n`;
    expect(linksThatNeedAPrivilege('a.ts', text)).toHaveLength(1);
  });

  it('refuses a link with no type, and a link function under another name', () => {
    expect(linksThatNeedAPrivilege('a.mjs', "fs.symlinkSync('/a', '/b');")).toHaveLength(1);
    expect(
      linksThatNeedAPrivilege('a.ts', "import { symlink as link } from 'node:fs/promises';"),
    ).toHaveLength(1);
  });

  it('takes a junction', () => {
    expect(linksThatNeedAPrivilege('a.ts', "symlinkSync('/a', '/b', 'junction');")).toEqual([]);
  });

  it('holds for every file that is not a test', () => {
    const found = ROOTS.flatMap((dir) => files(join(ROOT, dir))).flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      if (!text.includes('symlink')) return [];
      return linksThatNeedAPrivilege(relative(ROOT, path).split(sep).join('/'), text);
    });
    expect(found).toEqual([]);
  });
});
