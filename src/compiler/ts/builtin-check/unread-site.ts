import { SyntaxKind } from 'typescript/ast';
import type { Decorator, FunctionDeclaration, ModuleBlock, Node, SourceFile } from 'typescript/ast';
import {
  isAccessorDeclaration,
  isClassDeclaration,
  isClassExpression,
  isConstructorDeclaration,
  isDecorator,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIndexSignatureDeclaration,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isParameterDeclaration,
  isPropertyDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { attributeNameOf } from '../attribute.js';
import { isMixinDeclaration } from '../mixins.js';
import {
  ATTRIBUTE_NAMES,
  type AttributeSite,
  STAGE_ATTRIBUTES,
  STD140_NOT_APPLIED,
  misplacedAttribute,
  wgslAttributeSentence,
  unknownAttribute,
} from '../builtin-check.js';

export function unreadDecoratorSite(node: Node): AttributeSite | undefined {
  if (
    isVariableStatement(node) ||
    isEnumDeclaration(node) ||
    isInterfaceDeclaration(node) ||
    isTypeAliasDeclaration(node) ||
    isModuleDeclaration(node)
  ) {
    return 'a declaration';
  }
  if (isFunctionDeclaration(node)) {
    if (!isSourceFile(node.parent) && !isModuleBlock(node.parent)) return 'a local function';
    if (isMixinDeclaration(node)) return 'a mixin';
    return implementationOf(node) !== undefined ? 'an overload signature' : undefined;
  }
  if (isClassExpression(node)) return 'a class expression';
  if (isClassDeclaration(node)) {
    return isSourceFile(node.parent) || isModuleBlock(node.parent) ? undefined : 'a local class';
  }
  if (isConstructorDeclaration(node)) return 'a constructor';
  if (isIndexSignatureDeclaration(node)) return 'an index signature';
  if ((isMethodDeclaration(node) || isAccessorDeclaration(node)) && node.body === undefined) {
    return node.modifiers?.some((m) => m.kind === SyntaxKind.AbstractKeyword)
      ? 'an abstract member'
      : 'an overload signature';
  }
  if (
    isPropertyDeclaration(node) &&
    node.modifiers?.some((m) => m.kind === SyntaxKind.StaticKeyword)
  ) {
    return 'a static field';
  }
  if (isParameterDeclaration(node)) {
    const fn = node.parent;
    if (isConstructorDeclaration(fn)) {
      return fn.body === undefined ? 'an overload signature' : undefined;
    }
    const site = unreadDecoratorSite(fn);
    return site === 'a local function' ? undefined : site;
  }
  return undefined;
}

const isDeclared = (fn: Node): boolean =>
  isFunctionDeclaration(fn) &&
  (fn.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false);

function implementationOf(fn: FunctionDeclaration): FunctionDeclaration | undefined {
  if (fn.body !== undefined || fn.name === undefined) return undefined;
  if (isDeclared(fn)) return undefined;
  const statements = (fn.parent as SourceFile | ModuleBlock).statements;
  return statements.find(
    (s): s is FunctionDeclaration =>
      isFunctionDeclaration(s) && s.body !== undefined && s.name?.text === fn.name!.text,
  );
}

function implementationSite(d: Decorator): AttributeSite | undefined {
  const on = d.parent;
  const fn = isParameterDeclaration(on) ? on.parent : on;
  if (!isFunctionDeclaration(fn)) return undefined;
  const implementation = implementationOf(fn);
  if (implementation === undefined) return undefined;
  if (!isParameterDeclaration(on)) {
    return isSourceFile(fn.parent) ? 'a function' : "a namespace's function";
  }
  const isEntry = (implementation.modifiers ?? []).some((m) => {
    const name = isDecorator(m) ? attributeNameOf(m) : undefined;
    return name !== undefined && STAGE_ATTRIBUTES.includes(name);
  });
  return isEntry ? 'a parameter' : 'a parameter of a function that is not an entry';
}

export function unreadDecoratorRefusal(
  sourceFile: SourceFile,
  d: Decorator,
  site: AttributeSite,
): TsCompilerDiagnostic {
  const name = attributeNameOf(d);
  const message =
    name === undefined
      ? `"${d.getText(sourceFile)}" is not applied: ${site} takes no decorator. Remove it.`
      : name === 'pure' && site === 'a local function' && isDeclared(d.parent)
        ? '"@pure" marks a host function, and a host function is declared at the top level of ' +
          'the file: move the declaration there.'
        : name === 'std140'
          ? STD140_NOT_APPLIED
          : ATTRIBUTE_NAMES.includes(name)
            ? misplacedAttribute(name, site, implementationSite(d))
            : (wgslAttributeSentence(name, site) ?? unknownAttribute(name));
  return makeDiagnostic(sourceFile, d, message, TS_CODES.ATTRIBUTE_NAME);
}
