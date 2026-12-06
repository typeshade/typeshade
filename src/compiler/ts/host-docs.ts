import ts from 'typescript';
import { isStaticMember } from './class-names/member-modifiers.js';
import type { LinkedProgram } from './link/types.js';

export type DocBlock = readonly string[];

export interface ExportDocs {
  readonly blocks: readonly DocBlock[];
  readonly members: ReadonlyMap<string, readonly DocBlock[]>;
}

export const CONSTRUCTOR = 'constructor';

export function memberKey(
  name: string,
  { isStatic = false, half }: { readonly isStatic?: boolean; readonly half?: 'get' | 'set' } = {},
): string {
  return `${isStatic ? 'static ' : ''}${half === undefined ? '' : `${half} `}${name}`;
}

const STAR = 0x2a;
const SLASH = 0x2f;

const isJsDoc = (text: string, c: ts.CommentRange): boolean =>
  c.kind === ts.SyntaxKind.MultiLineCommentTrivia &&
  text.charCodeAt(c.pos + 2) === STAR &&
  text.charCodeAt(c.pos + 3) !== SLASH;

function dedent(line: string, column: number): string {
  let n = 0;
  while (n < column && (line[n] === ' ' || line[n] === '\t')) n++;
  return line.slice(n);
}

function blocksAbove(node: ts.Node, sf: ts.SourceFile): DocBlock[] {
  const text = sf.text;
  const comments = [
    ...(ts.isVariableDeclaration(node) ? (ts.getTrailingCommentRanges(text, node.pos) ?? []) : []),
    ...(ts.getLeadingCommentRanges(text, node.pos) ?? []),
  ];
  return comments
    .filter((c) => c.end <= node.end && isJsDoc(text, c))
    .map((c) => {
      const column = sf.getLineAndCharacterOfPosition(c.pos).character;
      return text
        .slice(c.pos, c.end)
        .split(/\r\n|\r|\n/)
        .map((line, i) => (i === 0 ? line : dedent(line, column)));
    });
}

function variableBlocks(d: ts.VariableDeclaration, sf: ts.SourceFile): DocBlock[] {
  const list = d.parent;
  if (!ts.isVariableDeclarationList(list)) return blocksAbove(d, sf);
  const statement = list.parent;
  const above =
    ts.isVariableStatement(statement) && list.declarations[0] === d
      ? blocksAbove(statement, sf)
      : [];
  return [...above, ...blocksAbove(d, sf)];
}

function carriesComment(member: ts.Node): boolean {
  if (ts.isConstructorDeclaration(member) || ts.isMethodDeclaration(member))
    return (
      member.body !== undefined ||
      (ts.getModifiers(member) ?? []).some((m) => m.kind === ts.SyntaxKind.AbstractKeyword)
    );
  return (
    ts.isEnumMember(member) ||
    ts.isPropertySignature(member) ||
    ts.isPropertyDeclaration(member) ||
    ts.isGetAccessorDeclaration(member) ||
    ts.isSetAccessorDeclaration(member)
  );
}

function membersOf(decl: ts.Node): readonly ts.Node[] {
  if (ts.isEnumDeclaration(decl) || ts.isClassDeclaration(decl) || ts.isInterfaceDeclaration(decl))
    return decl.members.filter(carriesComment);
  if (ts.isTypeAliasDeclaration(decl) && ts.isTypeLiteralNode(decl.type))
    return decl.type.members.filter(carriesComment);
  return [];
}

function basesOf(decl: ts.Node): string[] {
  if (!ts.isClassDeclaration(decl) && !ts.isInterfaceDeclaration(decl)) return [];
  return (decl.heritageClauses ?? [])
    .filter((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword)
    .flatMap((clause) => clause.types.map((type) => type.expression))
    .filter(ts.isIdentifier)
    .map((name) => name.text);
}

function memberName(member: ts.Node): string | undefined {
  const name = (member as ts.NamedDeclaration).name;
  if (name === undefined) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return ts.isPrivateIdentifier(name) && ts.isPropertyDeclaration(member) ? name.text : undefined;
}

function keyOf(member: ts.Node): string | undefined {
  if (ts.isConstructorDeclaration(member)) return CONSTRUCTOR;
  const name = memberName(member);
  if (name === undefined) return undefined;
  const half = ts.isGetAccessorDeclaration(member)
    ? 'get'
    : ts.isSetAccessorDeclaration(member)
      ? 'set'
      : undefined;
  return memberKey(name, {
    isStatic: isStaticMember(member),
    ...(half !== undefined ? { half } : {}),
  });
}

function writtenDeclaration(
  decl: ts.Node,
  face: ts.SourceFile,
  linked: LinkedProgram | undefined,
): { readonly node: ts.Node; readonly sf: ts.SourceFile } | undefined {
  if (linked === undefined) return { node: decl, sf: face };
  const at = linked.map(decl.getStart(face), decl.getEnd());
  if (at === undefined) return undefined;
  const sf = at.file.sourceFile;
  const statement = sf.statements.find((s) => s.getStart(sf) <= at.start && at.start < s.getEnd());
  if (statement === undefined) return undefined;
  if (!ts.isVariableStatement(statement)) return { node: statement, sf };
  const declarator = statement.declarationList.declarations.find(
    (d) => d.getStart(sf) <= at.start && at.start < d.getEnd(),
  );
  return declarator === undefined ? undefined : { node: declarator, sf };
}

function memberDocs(
  decl: ts.Node,
  face: ts.SourceFile,
  declared: ReadonlyMap<string, ts.Node>,
  linked: LinkedProgram | undefined,
  seen: Set<ts.Node>,
): Map<string, DocBlock[]> {
  const members = new Map<string, DocBlock[]>();
  const written = seen.has(decl) ? undefined : writtenDeclaration(decl, face, linked);
  if (written === undefined) return members;
  seen.add(decl);
  const own = membersOf(written.node);
  const ownConstructor = own.some(ts.isConstructorDeclaration);
  for (const member of own) {
    const key = keyOf(member);
    if (key === undefined) continue;
    const above = blocksAbove(member, written.sf);
    if (above.length > 0) members.set(key, above);
  }
  for (const base of basesOf(decl)) {
    const baseDecl = declared.get(base);
    if (baseDecl === undefined) continue;
    for (const [key, above] of memberDocs(baseDecl, face, declared, linked, seen))
      if (!members.has(key) && !(key === CONSTRUCTOR && ownConstructor)) members.set(key, above);
  }
  return members;
}

export function exportDocs(
  decl: ts.Node,
  face: ts.SourceFile,
  declared: ReadonlyMap<string, ts.Node>,
  linked?: LinkedProgram,
): ExportDocs | undefined {
  const written = writtenDeclaration(decl, face, linked);
  if (written === undefined) return undefined;
  const { node, sf } = written;
  const blocks = ts.isVariableDeclaration(node) ? variableBlocks(node, sf) : blocksAbove(node, sf);
  const members = memberDocs(decl, face, declared, linked, new Set());
  return blocks.length === 0 && members.size === 0 ? undefined : { blocks, members };
}

function withSentence(block: DocBlock, sentence: string): DocBlock {
  const kept = [...block.slice(0, -1), block[block.length - 1]!.replace(/\s*\*\/$/, '')];
  if (kept[kept.length - 1]!.trim() === '') kept.pop();
  const separated = /^\s*(\/\*\*|\*)?\s*$/.test(kept[kept.length - 1]!);
  return [...kept, ...(separated ? [] : [' *']), ` * ${sentence}`, ' */'];
}

export function commentLines(
  blocks: readonly DocBlock[],
  sentence?: string,
  indent = '',
): string[] {
  if (blocks.length === 0) return sentence === undefined ? [] : [`${indent}/** ${sentence} */`];
  const last = blocks[blocks.length - 1]!;
  const shown =
    sentence === undefined ? blocks : [...blocks.slice(0, -1), withSentence(last, sentence)];
  return shown.flatMap((block) => block.map((line) => indent + line));
}
