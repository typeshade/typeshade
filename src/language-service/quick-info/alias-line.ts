import type { Node } from 'typescript/ast';
import { isExportAssignment, isExportSpecifier } from 'typescript/ast/is';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import type { ProgramView } from '../session/program-view.js';
import { nameText, signatureText } from './display-text.js';
import { invokingCallOf, isConstructCall } from './invoking-call.js';
import { signatureAtCall } from './signature-choice.js';
import type { DisplayLine, Subject } from './subject.js';

function importOrExport(first: Node | undefined, name: string): string {
  const exported = first !== undefined && (isExportSpecifier(first) || isExportAssignment(first));
  return `${exported ? 'export' : 'import'} ${name}`;
}

export interface AliasTarget {
  readonly target: Subject;
  readonly trailer: string;
}

export function aliasTarget(view: ProgramView, subject: Subject): AliasTarget | undefined {
  const { symbol } = subject;
  const resolved = view.checker.getAliasedSymbol(symbol);
  if (resolved.id === symbol.id || resolved.declarations.length === 0) return undefined;
  const declaration = resolved.declarations[0]!.resolve(view.project);
  const name = declaration === undefined ? undefined : getNameOfDeclaration(declaration);
  if (declaration === undefined || name === undefined) return undefined;
  const first = symbol.declarations[0]?.resolve(view.project);
  return {
    target: {
      node: name as Node,
      symbol: resolved,
      flags: resolved.flags,
      meaning: subject.meaning,
      declaration,
      named: true,
      aliasName: symbol.name === 'default' ? undefined : symbol.name,
    },
    trailer: importOrExport(first, symbol.name),
  };
}

export function aliasCallLine(view: ProgramView, subject: Subject): DisplayLine | undefined {
  const call = invokingCallOf(subject.node);
  if (call === undefined) return undefined;
  const { node, symbol } = subject;
  const type = view.checker.getTypeOfSymbolAtLocation(symbol, node);
  const chosen = signatureAtCall(view, call, type);
  if (chosen === undefined) return undefined;
  const construct = isConstructCall(call) ? 'new ' : '';
  const overloads =
    chosen.all.length > 1
      ? ` (+${chosen.all.length - 1} overload${chosen.all.length === 2 ? '' : 's'})`
      : '';
  const first = symbol.declarations[0]?.resolve(view.project);
  const trailer = importOrExport(first, symbol.name);
  return {
    text: `(alias) ${construct}${nameText(view, symbol, node)}${signatureText(view, chosen.signature, node)}${overloads}\n${trailer}`,
    signature: chosen.signature,
    word: '(alias)',
  };
}
