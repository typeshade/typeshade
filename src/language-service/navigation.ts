import ts from 'typescript';
import type { CompileTsSourceResult } from '../compiler/ts/source-file.js';
import { isUseTypeshadeDirective } from '../compiler/ts/directive.js';
import { AMBIENT_LIB_URI } from './host.js';
import { nodeAtPosition, rangeForSpan, touchingNodeAtPosition } from './positions.js';
import { definitionEntriesAt, guardedDecoratorAt, swizzleEntriesAt } from './definition.js';
import { isSwizzleAt } from './swizzle.js';
import { WGSL_BUILTIN_NAMES } from './ambient.js';
import type {
  TypeshadeDocumentSymbol,
  TypeshadeLocation,
  TypeshadeRange,
  TypeshadeSymbolKind,
  TypeshadeTextEdit,
} from './types.js';

function spanOfNode(node: ts.Node): { start: number; length: number } {
  return { start: node.getStart(), length: node.getEnd() - node.getStart() };
}

function isDecoratorOnFunctionDeclarationAt(sourceFile: ts.SourceFile, offset: number): boolean {
  return guardedDecoratorAt(sourceFile, offset) !== undefined;
}

function decoratorsOf(node: ts.Node): readonly ts.Decorator[] {
  if (ts.canHaveDecorators(node)) return ts.getDecorators(node) ?? [];
  const modifiers = (node as { modifiers?: readonly ts.ModifierLike[] }).modifiers ?? [];
  return modifiers.filter(ts.isDecorator);
}

function decoratorTextsOf(node: ts.Node, sourceFile: ts.SourceFile): readonly string[] {
  return decoratorsOf(node).map((d) => d.getText(sourceFile));
}

export function stageOf(
  node: ts.FunctionDeclaration,
  sourceFile: ts.SourceFile,
): string | undefined {
  for (const text of decoratorTextsOf(node, sourceFile)) {
    if (/^@vertex\b/.test(text)) return 'vertex';
    if (/^@fragment\b/.test(text)) return 'fragment';
    if (/^@compute\b/.test(text)) return 'compute';
  }
  return undefined;
}

function locationsFrom(
  program: ts.Program,
  entries: readonly { fileName: string; textSpan: ts.TextSpan }[],
  ambientLibUri: string | undefined,
): TypeshadeLocation[] {
  const out: TypeshadeLocation[] = [];
  for (const entry of entries) {
    const inAmbientLib = entry.fileName === AMBIENT_LIB_URI;
    if (inAmbientLib && ambientLibUri === undefined) continue;
    const sf = program.getSourceFile(entry.fileName);
    if (!sf) continue;
    out.push({
      uri: inAmbientLib ? ambientLibUri! : entry.fileName,
      range: rangeForSpan(sf, entry.textSpan),
    });
  }
  return out;
}

export function getDefinition(
  languageService: ts.LanguageService,
  program: ts.Program,
  uri: string,
  offset: number,
  ambientLibUri?: string,
): TypeshadeLocation[] {
  return locationsFrom(
    program,
    definitionEntriesAt(languageService, program, uri, offset),
    ambientLibUri,
  );
}

export function getReferences(
  languageService: ts.LanguageService,
  program: ts.Program,
  uri: string,
  offset: number,
  options?: { includeDeclaration?: boolean },
  ambientLibUri?: string,
): TypeshadeLocation[] {
  const symbols = languageService.findReferences(uri, offset);
  if (!symbols) return [];
  const includeDeclaration = options?.includeDeclaration ?? true;
  const entries = symbols.flatMap((s) => [
    ...s.references.filter(
      (r) => r.fileName !== AMBIENT_LIB_URI && (includeDeclaration || !r.isDefinition),
    ),
    ...(includeDeclaration && s.definition.fileName === AMBIENT_LIB_URI ? [s.definition] : []),
  ]);
  const vectors = includeDeclaration
    ? swizzleEntriesAt(program, uri, offset).filter((e) => e.fileName === AMBIENT_LIB_URI)
    : [];
  return locationsFrom(program, [...entries, ...vectors], ambientLibUri);
}

function interfaceOrAliasMembers(
  stmt: ts.Statement,
): { nameNode: ts.Identifier; members: readonly ts.TypeElement[] } | undefined {
  if (ts.isInterfaceDeclaration(stmt)) return { nameNode: stmt.name, members: stmt.members };
  if (ts.isTypeAliasDeclaration(stmt) && ts.isTypeLiteralNode(stmt.type)) {
    return { nameNode: stmt.name, members: stmt.type.members };
  }
  return undefined;
}

export function getDocumentSymbols(
  sourceFile: ts.SourceFile,
  analysis: CompileTsSourceResult,
): TypeshadeDocumentSymbol[] {
  const structNames = new Set(analysis.structs.map((s) => s.decl.name));
  const bindingNames = new Set(analysis.bindings.map((b) => b.name));
  const constNames = new Set(analysis.consts.map((c) => c.name));

  const symbols: TypeshadeDocumentSymbol[] = [];
  for (const stmt of sourceFile.statements) {
    if (ts.isClassDeclaration(stmt) && stmt.name) {
      const kind: TypeshadeSymbolKind = structNames.has(stmt.name.text) ? 'struct' : 'variable';
      const children: TypeshadeDocumentSymbol[] = [];
      for (const member of stmt.members) {
        if (ts.isPropertyDeclaration(member) && ts.isIdentifier(member.name)) {
          children.push({
            name: member.name.text,
            kind: 'field',
            range: rangeForSpan(sourceFile, spanOfNode(member)),
            selectionRange: rangeForSpan(sourceFile, spanOfNode(member.name)),
          });
        }
      }
      symbols.push({
        name: stmt.name.text,
        kind,
        range: rangeForSpan(sourceFile, spanOfNode(stmt)),
        selectionRange: rangeForSpan(sourceFile, spanOfNode(stmt.name)),
        ...(children.length ? { children } : {}),
      });
    } else if (interfaceOrAliasMembers(stmt)) {
      const { nameNode, members } = interfaceOrAliasMembers(stmt)!;
      if (structNames.has(nameNode.text)) {
        const children: TypeshadeDocumentSymbol[] = [];
        for (const member of members) {
          if (ts.isPropertySignature(member) && ts.isIdentifier(member.name)) {
            children.push({
              name: member.name.text,
              kind: 'field',
              range: rangeForSpan(sourceFile, spanOfNode(member)),
              selectionRange: rangeForSpan(sourceFile, spanOfNode(member.name)),
            });
          }
        }
        symbols.push({
          name: nameNode.text,
          kind: 'struct',
          range: rangeForSpan(sourceFile, spanOfNode(stmt)),
          selectionRange: rangeForSpan(sourceFile, spanOfNode(nameNode)),
          ...(children.length ? { children } : {}),
        });
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const stage = stageOf(stmt, sourceFile);
      const children: TypeshadeDocumentSymbol[] = [];
      for (const param of stmt.parameters) {
        if (ts.isIdentifier(param.name)) {
          children.push({
            name: param.name.text,
            kind: 'parameter',
            range: rangeForSpan(sourceFile, spanOfNode(param)),
            selectionRange: rangeForSpan(sourceFile, spanOfNode(param.name)),
          });
        }
      }
      symbols.push({
        name: stmt.name.text,
        kind: stage ? 'entry' : 'function',
        ...(stage ? { detail: stage } : {}),
        range: rangeForSpan(sourceFile, spanOfNode(stmt)),
        selectionRange: rangeForSpan(sourceFile, spanOfNode(stmt.name)),
        ...(children.length ? { children } : {}),
      });
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const name = decl.name.text;
        const kind: TypeshadeSymbolKind = bindingNames.has(name)
          ? 'resource'
          : constNames.has(name)
            ? 'constant'
            : 'variable';
        symbols.push({
          name,
          kind,
          range: rangeForSpan(sourceFile, spanOfNode(decl)),
          selectionRange: rangeForSpan(sourceFile, spanOfNode(decl.name)),
        });
      }
    }
  }
  return symbols;
}

function isBuiltinStringLiteralAt(sourceFile: ts.SourceFile, offset: number): boolean {
  const node = nodeAtPosition(sourceFile, offset);
  if (!ts.isStringLiteralLike(node)) return false;
  const call = node.parent;
  return (
    ts.isCallExpression(call) &&
    ts.isIdentifier(call.expression) &&
    call.expression.text === 'builtin' &&
    call.arguments[0] === node &&
    WGSL_BUILTIN_NAMES.includes(node.text)
  );
}

function isUseTypeshadeDirectiveAt(sourceFile: ts.SourceFile, offset: number): boolean {
  const node = nodeAtPosition(sourceFile, offset);
  return ts.isStringLiteral(node) && isUseTypeshadeDirective(node.parent);
}

function definesInAmbientLib(
  languageService: ts.LanguageService,
  uri: string,
  offset: number,
): boolean {
  const defs = languageService.getDefinitionAtPosition(uri, offset);
  return defs !== undefined && defs.some((d) => d.fileName === AMBIENT_LIB_URI);
}

function namesSwizzleAt(
  languageService: ts.LanguageService,
  sourceFile: ts.SourceFile,
  offset: number,
): boolean {
  const program = languageService.getProgram();
  const node = touchingNodeAtPosition(sourceFile, offset);
  return program !== undefined && isSwizzleAt(program.getTypeChecker(), node);
}

function isRenameRefusedAt(
  languageService: ts.LanguageService,
  sourceFile: ts.SourceFile,
  uri: string,
  offset: number,
): boolean {
  return (
    isUseTypeshadeDirectiveAt(sourceFile, offset) ||
    isBuiltinStringLiteralAt(sourceFile, offset) ||
    isDecoratorOnFunctionDeclarationAt(sourceFile, offset) ||
    namesSwizzleAt(languageService, sourceFile, offset) ||
    definesInAmbientLib(languageService, uri, offset)
  );
}

export function prepareRename(
  languageService: ts.LanguageService,
  sourceFile: ts.SourceFile,
  uri: string,
  offset: number,
): { range: TypeshadeRange; placeholder: string } | undefined {
  if (isRenameRefusedAt(languageService, sourceFile, uri, offset)) return undefined;
  const info = languageService.getRenameInfo(uri, offset, {});
  if (!info.canRename) return undefined;
  return { range: rangeForSpan(sourceFile, info.triggerSpan), placeholder: info.displayName };
}

export function rename(
  languageService: ts.LanguageService,
  program: ts.Program,
  sourceFile: ts.SourceFile,
  uri: string,
  offset: number,
  newName: string,
): Readonly<Record<string, readonly TypeshadeTextEdit[]>> {
  if (prepareRename(languageService, sourceFile, uri, offset) === undefined) return {};
  const locations = languageService.findRenameLocations(uri, offset, false, false, false);
  if (!locations) return {};
  const out: Record<string, TypeshadeTextEdit[]> = {};
  for (const loc of locations) {
    if (loc.fileName === AMBIENT_LIB_URI) continue;
    const sf = program.getSourceFile(loc.fileName);
    if (!sf) continue;
    const edits = (out[loc.fileName] ??= []);
    edits.push({ range: rangeForSpan(sf, loc.textSpan), newText: newName });
  }
  return out;
}
