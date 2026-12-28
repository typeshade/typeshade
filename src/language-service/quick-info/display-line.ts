import { isConstructorDeclaration } from 'typescript/ast/is';
import type { ProgramView } from '../session/program-view.js';
import { aliasCallLine, aliasTarget } from './alias-line.js';
import { categoryOf } from './category.js';
import { declarationWord } from './declaration-word.js';
import { nameText } from './display-text.js';
import { functionLine } from './function-line.js';
import { invokingCallOf, isConstructCall } from './invoking-call.js';
import type { DisplayLine, Subject } from './subject.js';
import { classLine, enumMemberLine, typeAliasLine, typeParameterLine } from './type-line.js';
import { valueLine } from './value-line.js';

function plain(text: string, word: string): DisplayLine {
  return { text, signature: undefined, word };
}

function constructedClassLine(view: ProgramView, subject: Subject): DisplayLine | undefined {
  const { node } = subject;
  const declared = isConstructorDeclaration(node);
  const call = invokingCallOf(node);
  if (!declared && (call === undefined || !isConstructCall(call))) return undefined;
  const shown = declared ? { ...subject, declaration: node, named: true } : subject;
  const line = functionLine(view, shown, 'constructor');
  return line.signature === undefined ? undefined : { ...line, word: 'constructor' };
}

export function displayLine(view: ProgramView, subject: Subject): DisplayLine | undefined {
  const category = categoryOf(subject.flags, subject.meaning);
  if (category === undefined) return undefined;
  const word = declarationWord(category, subject.declaration, subject.named);
  const name = (): string => subject.aliasName ?? nameText(view, subject.symbol, subject.node);
  switch (category) {
    case 'variable':
    case 'property':
    case 'accessor':
      return { ...valueLine(view, subject, word), word };
    case 'function':
    case 'method':
    case 'constructor':
      return { ...functionLine(view, subject, word), word };
    case 'class':
      return constructedClassLine(view, subject) ?? plain(classLine(view, subject, word), word);
    case 'interface':
      return plain(classLine(view, subject, word), word);
    case 'typeAlias':
      return plain(typeAliasLine(view, subject, word), word);
    case 'enum':
    case 'module':
      return plain(`${word} ${name()}`, word);
    case 'enumMember':
      return plain(enumMemberLine(view, subject, word), word);
    case 'typeParameter':
      return plain(typeParameterLine(view, subject, word), word);
    case 'alias': {
      const called = aliasCallLine(view, subject);
      if (called !== undefined) return called;
      const resolved = aliasTarget(view, subject);
      const inner = resolved === undefined ? undefined : displayLine(view, resolved.target);
      return resolved === undefined || inner === undefined
        ? plain(`import ${subject.symbol.name}`, word)
        : { ...inner, valueName: undefined, text: `${word} ${inner.text}\n${resolved.trailer}` };
    }
  }
}
