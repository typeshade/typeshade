import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAssignment,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../src/compiler/ts/program/source-file.js';
import { describeFinding, finding, type Finding } from './finding.js';

export const COVERAGE_DIR = 'src/core/coverage/';
export const LINE_CITATION_KIND = 'cited by line path';

const SEGMENT_SEPARATOR = '; ';
const SEGMENT_PATH = /^[\w@./-]+/;
const LINE_LIST = /^:\d/;

export interface Citation {
  readonly segments: number;
  readonly example: string;
}

export type Citations = ReadonlyMap<string, Citation>;

export const isCoveragePath = (path: string): boolean =>
  path.startsWith(COVERAGE_DIR) && path.endsWith('.ts') && !path.endsWith('.test.ts');

function stringValue(node: Expression): string | undefined {
  if (isStringLiteralLikeNode(node)) return node.text;
  if (isParenthesizedExpression(node)) return stringValue(node.expression);
  if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.PlusToken) {
    const left = stringValue(node.left);
    const right = stringValue(node.right);
    return left === undefined || right === undefined ? undefined : left + right;
  }
  return undefined;
}

function evidenceStrings(path: string, text: string): { value: string; line: number }[] {
  const source = parseSourceFile(path, text);
  const found: { value: string; line: number }[] = [];
  const visit = (node: Node): void => {
    if (isPropertyAssignment(node) && isIdentifier(node.name) && node.name.text === 'evidence') {
      const value = stringValue(node.initializer);
      if (value !== undefined) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        found.push({ value, line });
      }
    }
    node.forEachChild(visit);
  };
  visit(source);
  return found;
}

export function lineCitedPaths(texts: ReadonlyMap<string, string>): Citations {
  const counts = new Map<string, { segments: number; example: string }>();
  for (const [path, text] of texts) {
    if (!isCoveragePath(path)) continue;
    for (const { value, line } of evidenceStrings(path, text)) {
      for (const segment of value.split(SEGMENT_SEPARATOR)) {
        const cited = SEGMENT_PATH.exec(segment)?.[0];
        if (cited === undefined || !LINE_LIST.test(segment.slice(cited.length))) continue;
        const known = counts.get(cited);
        if (known) known.segments += 1;
        else counts.set(cited, { segments: 1, example: `${path}:${line}` });
      }
    }
  }
  return counts;
}

export function citationFinding(path: string, citation: Citation): Finding {
  const count =
    citation.segments === 1 ? '1 citing segment' : `${citation.segments} citing segments`;
  return finding(
    LINE_CITATION_KIND,
    path,
    `${count}, for example in the row at ${citation.example}; a move shifts the lines, so change the citations to symbol anchors first`,
  );
}

export function lineCitationFindings(
  texts: ReadonlyMap<string, string>,
  paths: readonly string[],
): Finding[] {
  const cited = lineCitedPaths(texts);
  return paths
    .filter((path) => path.endsWith('.ts') && cited.has(path))
    .map((path) => citationFinding(path, cited.get(path)!));
}

export function workingCoverageTexts(root: string): Map<string, string> {
  const dir = join(root, COVERAGE_DIR);
  const texts = new Map<string, string>();
  if (!existsSync(dir)) return texts;
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = `${COVERAGE_DIR}${relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/')}`;
    if (isCoveragePath(path)) texts.set(path, readFileSync(join(root, path), 'utf8'));
  }
  return texts;
}

export function lineCitationRefusals(texts: ReadonlyMap<string, string>, path: string): string[] {
  return lineCitationFindings(texts, [path]).map(describeFinding);
}
