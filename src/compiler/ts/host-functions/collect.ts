// Implements: Rule 6.12

import type { FunctionDeclaration, Identifier, SourceFile } from 'typescript/ast';
import { isFunctionDeclaration, isModuleBlock } from 'typescript/ast/is';
import { holderOf, type DeclaredFunction } from '../lower/declared-function.js';
import { typeKey, type FuncDecl } from '../../../core/ir/index.js';
import { isExternFn, type ExternDecl } from '../../../core/ir/host-functions.js';
import { hostSpelling, type HostTarget } from '../../../core/host-spelling.js';
import { TS_CODES, type TsCode } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { shownPath } from '../link/generated-names.js';
import { pushDiag } from '../lower/push-diag.js';
import type { NamespaceFunction } from '../lower/function/namespace-functions.js';
import { isHostDeclaration } from './declaration.js';
import { spanOf } from '../span.js';
import { fileFunctionsOf } from '../context.js';
import { declaringFileOf, sameFile, writtenName } from '../written-context.js';
import { hostKey, markHostStub, recordHostDecls, recordRenamed } from './registry.js';
import { recordDeclaration, type DeclaredSymbolSink } from '../symbols.js';
import { globalSignature } from './global-signature.js';
import { hostGlobalSites, type GlobalSite } from './global-statements.js';
import { hostSignature } from './host-signature.js';
import { alsoDeclares } from './refusals.js';
import { otherDeclarations, takesHostSpelling } from './same-file-names.js';

export const hostTakes = (
  callees: ReadonlyMap<string, FuncDecl>,
  name: string,
  declaration: DeclaredFunction,
): boolean => !isModuleBlock(holderOf(declaration).parent) && callees.has(hostKey(name));

export function collectHosts(
  decls: readonly NamespaceFunction[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  callees: Map<string, FuncDecl>,
  symbols?: DeclaredSymbolSink,
): readonly NamespaceFunction[] {
  const { refused } = fileFunctionsOf(callees);
  const hosts = hostCollector(sourceFile, diagnostics, callees, refused, symbols);
  const functions = decls.filter(({ node, prefix }) => {
    if (!isHostDeclaration(node)) return true;
    hosts.declare(node, prefix);
    return false;
  });
  for (const site of hostGlobalSites(sourceFile)) hosts.declareGlobal(site);
  return functions;
}

type HostNode = FunctionDeclaration | GlobalSite['node'];

interface Declared {
  readonly node: HostNode;
  readonly decl: ExternDecl;
}

interface HostCollector {
  declare(node: FunctionDeclaration, prefix: string): void;
  declareGlobal(site: GlobalSite): void;
}

const signatureOf = (d: ExternDecl): string =>
  isExternFn(d)
    ? `${d.pure === true ? 'pure ' : ''}${d.params.map((p) => typeKey(p.type)).join(',')}:${typeKey(d.ret)}`
    : typeKey(d.type);

const withoutMark = (d: ExternDecl): string => signatureOf(d).replace(/^pure /, '');

function markedOnce(name: string, first: HostNode, again: HostNode): string {
  const where = sameFile(first, again)
    ? `"${name}" is declared`
    : `${[first, again].map((n) => `"${shownPath(declaringFileOf(n))}"`).join(' and ')} declare ` +
      `"${name}"`;
  return (
    `${where} once with "@pure" and once without, and the host has one function "${name}": ` +
    'put "@pure" on both declarations or on neither.'
  );
}

const nameOf = (node: HostNode): Identifier => node.name as Identifier;

function hostCollector(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  callees: Map<string, FuncDecl>,
  refused: Set<string>,
  symbols: DeclaredSymbolSink | undefined,
): HostCollector {
  const declared = new Map<string, Declared>();
  const externs: ExternDecl[] = [];
  recordHostDecls(sourceFile, externs);
  const renamed = new Map<string, string>();
  recordRenamed(sourceFile, renamed);
  const spelled = new Map<string, string>();
  const report = (node: HostNode, text: string, code: TsCode): void =>
    pushDiag(diagnostics, sourceFile, nameOf(node), text, code);

  const again = (first: Declared, node: HostNode, decl: ExternDecl): void => {
    const sameKind = isExternFn(first.decl) === isExternFn(decl);
    const same = sameKind && signatureOf(first.decl) === signatureOf(decl);
    const name = writtenName(nameOf(node));
    if (!same) {
      callees.delete(hostKey(decl.name));
      refused.add(decl.name);
      if (!isExternFn(first.decl))
        externs.splice(
          externs.findIndex((x) => x.name === hostKey(first.decl.name)),
          1,
        );
    }
    if (!sameKind) {
      report(
        node,
        `"${name}" is declared as a function and as a global the host supplies, and the host ` +
          `has one "${name}": rename one of them.`,
        TS_CODES.DUPLICATE_SYMBOL,
      );
      return;
    }
    const what = isExternFn(decl) ? 'function' : 'global';
    const marksOnly = !same && sameKind && withoutMark(first.decl) === withoutMark(decl);
    if (marksOnly) {
      report(node, markedOnce(name, first.node, node), TS_CODES.DUPLICATE_SYMBOL);
      return;
    }
    if (!sameFile(first.node, node)) {
      if (same) return;
      const files = [first.node, node].map((n) => `"${shownPath(declaringFileOf(n))}"`);
      const shape = isExternFn(decl) ? 'signatures' : 'types';
      report(
        node,
        `${files.join(' and ')} declare "${name}" with two ${shape}, and the host has one ` +
          `${what} "${name}": make the two declarations the same.`,
        TS_CODES.DUPLICATE_SYMBOL,
      );
    } else if (same) {
      report(node, `Duplicate ${what} "${name}".`, TS_CODES.DUPLICATE_SYMBOL);
    } else if (isExternFn(decl)) {
      report(
        node,
        `Host function "${name}" has a second signature, which is not supported yet: declare ` +
          `one, or give each function its own name.`,
        TS_CODES.FUNCTION_SHAPE,
      );
    } else {
      report(
        node,
        `Host global "${name}" is declared with a second type: declare one, or give each global ` +
          `its own name.`,
        TS_CODES.DUPLICATE_SYMBOL,
      );
    }
  };

  const others = otherDeclarations(sourceFile);
  const declaredBeside = (node: HostNode, name: string): boolean => {
    const global = !isFunctionDeclaration(node);
    const here = others.filter((o) => sameFile(o.name, node) && (global || !o.body));
    if (here.some((o) => writtenName(o.name) === name)) {
      report(node, alsoDeclares(name), TS_CODES.DUPLICATE_SYMBOL);
      return true;
    }
    const taken = here.find((o) => o.fixed && takesHostSpelling(o.name.text, name));
    if (taken === undefined) return false;
    report(
      node,
      `"${name}" is supplied by the host and is spelled "${taken.name.text}" in WGSL, a name ` +
        `this file declares and cannot change: rename that declaration.`,
      TS_CODES.DUPLICATE_SYMBOL,
    );
    return true;
  };

  const clash = (node: HostNode, decl: ExternDecl, name: string): boolean => {
    for (const target of ['wgsl', 'glsl'] satisfies HostTarget[]) {
      const spelling = hostSpelling({ name }, target);
      const key = `${target}:${spelling}`;
      const other = spelled.get(key);
      if (other !== undefined && other !== name) {
        const bothFunctions =
          isExternFn(decl) && externs.every((x) => isExternFn(x) || x.name !== hostKey(other));
        report(
          node,
          `Host ${bothFunctions ? 'functions' : 'symbols'} "${other}" and "${name}" are both ` +
            `spelled "${spelling}" in ` +
            `${target.toUpperCase()}: rename one of them.`,
          TS_CODES.DUPLICATE_SYMBOL,
        );
        return true;
      }
      spelled.set(key, name);
    }
    return false;
  };

  const admit = (node: HostNode, decl: ExternDecl): string | undefined => {
    const name = writtenName(nameOf(node));
    const first = declared.get(name);
    if (first !== undefined) return void again(first, node, decl);
    if (declaredBeside(node, name) || clash(node, decl, name)) return void refused.add(decl.name);
    const key = hostKey(decl.name);
    renamed.set(key, name);
    declared.set(name, { node, decl });
    externs.push({ ...decl, name: key });
    return key;
  };

  const inNamespace = (node: HostNode, prefix: string): void => {
    const name = writtenName(nameOf(node));
    report(
      node,
      `"${name}" is declared with "declare" inside a namespace, which is not supported yet: ` +
        `a member is emitted as "${prefix}_${name}", and the host defines "${name}". Declare ` +
        `it at the top of the file.`,
      TS_CODES.UNSUPPORTED,
    );
    refused.add(`${prefix}_${nameOf(node).text}`);
  };

  return {
    declareGlobal({ node, prefix }) {
      if (prefix !== '') return inNamespace(node, prefix);
      const decl = globalSignature(node, sourceFile, diagnostics);
      if (decl === undefined) return void refused.add(node.name.text);
      if (admit(node, decl) === undefined) return;
      recordDeclaration(symbols, sourceFile, node.name, {
        name: writtenName(node.name),
        kind: 'const',
        type: decl.type,
        mutable: false,
      });
    },
    declare(node, prefix) {
      if (prefix !== '') return inNamespace(node, prefix);
      const decl = hostSignature(node, sourceFile, diagnostics);
      if (decl === undefined) {
        refused.add(node.name!.text);
        return;
      }
      const key = admit(node, decl);
      if (key === undefined) return;
      const stub: FuncDecl = {
        name: key,
        params: decl.params,
        ret: decl.ret,
        body: [],
        span: spanOf(sourceFile, node),
        nameSpan: spanOf(sourceFile, node.name!),
      };
      markHostStub(stub);
      callees.set(key, stub);
    },
  };
}
