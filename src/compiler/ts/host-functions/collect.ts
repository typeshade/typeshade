// Implements: Rule 6.12

import type { FunctionDeclaration, SourceFile } from 'typescript/ast';
import { isModuleBlock } from 'typescript/ast/is';
import { holderOf, type DeclaredFunction } from '../lower/declared-function.js';
import { typeKey, type ExternFnDecl, type FuncDecl } from '../../../core/ir/index.js';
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
): readonly NamespaceFunction[] {
  const { refused } = fileFunctionsOf(callees);
  const hosts = hostCollector(sourceFile, diagnostics, callees, refused);
  return decls.filter(({ node, prefix }) => {
    if (!isHostDeclaration(node)) return true;
    hosts.declare(node, prefix);
    return false;
  });
}

interface Declared {
  readonly node: FunctionDeclaration;
  readonly decl: ExternFnDecl;
  readonly stub: FuncDecl;
}

interface HostCollector {
  declare(node: FunctionDeclaration, prefix: string): void;
}

const signatureOf = (d: ExternFnDecl): string =>
  `${d.params.map((p) => typeKey(p.type)).join(',')}:${typeKey(d.ret)}`;

function hostCollector(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  callees: Map<string, FuncDecl>,
  refused: Set<string>,
): HostCollector {
  const declared = new Map<string, Declared>();
  const externs: ExternFnDecl[] = [];
  recordHostDecls(sourceFile, externs);
  const renamed = new Map<string, string>();
  recordRenamed(sourceFile, renamed);
  const spelled = new Map<string, string>();
  const report = (node: FunctionDeclaration, text: string, code: TsCode): void =>
    pushDiag(diagnostics, sourceFile, node.name!, text, code);

  const again = (first: Declared, node: FunctionDeclaration, decl: ExternFnDecl): void => {
    const same = signatureOf(first.decl) === signatureOf(decl);
    const name = writtenName(node.name!);
    if (!same) {
      callees.delete(hostKey(decl.name));
      refused.add(decl.name);
    }
    if (!sameFile(first.node, node)) {
      if (same) return;
      const files = [first.node, node].map((n) => `"${shownPath(declaringFileOf(n))}"`);
      report(
        node,
        `${files.join(' and ')} declare "${name}" with two signatures, and the host has one ` +
          `function "${name}": make the two declarations the same.`,
        TS_CODES.DUPLICATE_SYMBOL,
      );
    } else if (same) {
      report(node, `Duplicate function "${name}".`, TS_CODES.DUPLICATE_SYMBOL);
    } else {
      report(
        node,
        `Host function "${name}" has a second signature, which is not supported yet: declare ` +
          `one, or give each function its own name.`,
        TS_CODES.FUNCTION_SHAPE,
      );
    }
  };

  const others = otherDeclarations(sourceFile);
  const declaredBeside = (node: FunctionDeclaration, name: string): boolean => {
    const here = others.filter((o) => sameFile(o.name, node));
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

  const clash = (node: FunctionDeclaration, name: string): boolean => {
    for (const target of ['wgsl', 'glsl'] satisfies HostTarget[]) {
      const spelling = hostSpelling({ name }, target);
      const key = `${target}:${spelling}`;
      const other = spelled.get(key);
      if (other !== undefined && other !== name) {
        report(
          node,
          `Host functions "${other}" and "${name}" are both spelled "${spelling}" in ` +
            `${target.toUpperCase()}: rename one of them.`,
          TS_CODES.DUPLICATE_SYMBOL,
        );
        return true;
      }
      spelled.set(key, name);
    }
    return false;
  };

  return {
    declare(node, prefix) {
      const name = writtenName(node.name!);
      if (prefix !== '') {
        report(
          node,
          `"${name}" is declared with "declare" inside a namespace, which is not supported yet: ` +
            `a member is emitted as "${prefix}_${name}", and the host defines "${name}". Declare ` +
            `it at the top of the file.`,
          TS_CODES.UNSUPPORTED,
        );
        refused.add(`${prefix}_${node.name!.text}`);
        return;
      }
      const decl = hostSignature(node, sourceFile, diagnostics);
      if (decl === undefined) {
        refused.add(node.name!.text);
        return;
      }
      const first = declared.get(name);
      if (first !== undefined) return again(first, node, decl);
      if (declaredBeside(node, name) || clash(node, name)) {
        refused.add(decl.name);
        return;
      }
      const key = hostKey(decl.name);
      renamed.set(key, name);
      const keyed = { ...decl, name: key };
      const stub: FuncDecl = {
        name: key,
        params: decl.params,
        ret: decl.ret,
        body: [],
        span: spanOf(sourceFile, node),
        nameSpan: spanOf(sourceFile, node.name!),
      };
      markHostStub(stub);
      declared.set(name, { node, decl, stub });
      externs.push(keyed);
      callees.set(key, stub);
    },
  };
}
