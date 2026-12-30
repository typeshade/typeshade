import { SyntaxKind } from 'typescript/ast';
import type {
  ClassExpression,
  Expression,
  FunctionLikeDeclaration,
  HeritageClause,
  Node,
  SourceFile,
  Statement,
  TypeNode,
} from 'typescript/ast';
import {
  isBlock,
  isClassDeclaration,
  isClassLikeDeclaration,
  isDecorator,
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAssignment,
  isPropertySignatureDeclaration,
  isReturnStatement,
  isShorthandPropertyAssignment,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import type { StructField } from '../../../core/ir/nodes.js';
import { structT, typeKey as typeKeyOf } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { undeclaredTypeName } from '../type-map.js';
import { declaresEntry, stageCallOf } from '../stage-call.js';
import { applyMixins, isMixinHeritage, type MixinApplication } from '../mixins.js';
import { authorTypeText } from '../context.js';
import { genericStructName } from '../generic-structs.js';
import { isCollidingName, refusedTypesOf } from '../type-map/refused-types.js';
import { namespaceClassAround } from '../namespaces.js';
import type {
  CollectedStruct,
  RestrictedField,
  PrivateField,
  ReadonlyOwner,
} from '../struct-model.js';
import type { Candidate } from './candidate.js';
import { diag } from './diagnostics.js';
import { keepNarrowedKeys, keysUnder } from './narrowed-keys.js';
import { eachTypeName } from './type-names.js';
import { heritageTarget } from '../syntax/heritage-target.js';

export function reachableCandidates(
  sourceFile: SourceFile,
  candidates: ReadonlyMap<string, Candidate>,
  aliases?: ReadonlyMap<string, TypeNode>,
): Set<string> {
  const reachable = new Set<string>();
  const pending: string[] = [];
  const followed = new Set<string>();
  const see = (name: string): void => {
    const target = aliases?.get(name);
    if (target !== undefined && !followed.has(name)) {
      followed.add(name);
      eachTypeName(target, see);
    }
    if (!candidates.has(name) || reachable.has(name)) return;
    reachable.add(name);
    pending.push(name);
  };
  for (const stmt of sourceFile.statements) {
    if (isTypeAliasDeclaration(stmt) || isInterfaceDeclaration(stmt)) continue;
    eachTypeName(stmt, see);
  }
  for (const stmt of sourceFile.statements) {
    if (!isClassDeclaration(stmt)) continue;
    eachHeritageName(stmt.heritageClauses, see);
  }
  for (const names of entryResultLiterals(sourceFile)) {
    for (const candidate of candidates.values()) {
      const fields = candidate.members.flatMap((m) =>
        isPropertySignatureDeclaration(m) && isIdentifier(m.name) ? [m.name.text] : [],
      );
      if (
        fields.length === candidate.members.length &&
        fields.length === names.size &&
        fields.every((f) => names.has(f))
      )
        see(candidate.name);
    }
  }
  while (pending.length > 0) {
    const candidate = candidates.get(pending.pop()!);
    if (!candidate) continue;
    for (const member of candidate.members) {
      if (isPropertySignatureDeclaration(member) && member.type) eachTypeName(member.type, see);
    }
    eachHeritageName(candidate.heritage, see);
  }
  return reachable;
}

function entryResultLiterals(sourceFile: SourceFile): Set<string>[] {
  const out: Set<string>[] = [];
  const entries: FunctionLikeDeclaration[] = [];
  const visitStatements = (statements: readonly Statement[]): void => {
    for (const stmt of statements) {
      const sc = stageCallOf(stmt);
      if (sc !== undefined && declaresEntry(sc.callee)) entries.push(sc.fn);
      else if (
        isFunctionDeclaration(stmt) &&
        (stmt.modifiers ?? [])
          .filter(isDecorator)
          .some((d) => /^@(vertex|fragment|compute)\b/.test(d.getText(sourceFile)))
      )
        entries.push(stmt);
      else if (isModuleDeclaration(stmt) && stmt.body !== undefined && isModuleBlock(stmt.body))
        visitStatements(stmt.body.statements);
    }
  };
  visitStatements(sourceFile.statements);
  for (const fn of entries) {
    if (fn.type !== undefined || fn.body === undefined) continue;
    const returned = (value: Expression): void => {
      let e: Expression = value;
      while (isParenthesizedExpression(e)) e = e.expression;
      if (!isObjectLiteralExpression(e)) return;
      const names = e.properties.map((p) =>
        (isPropertyAssignment(p) || isShorthandPropertyAssignment(p)) && isIdentifier(p.name)
          ? p.name.text
          : undefined,
      );
      if (names.every((n) => n !== undefined)) out.push(new Set(names as string[]));
    };
    const walk = (node: Node): void => {
      if (isFunctionLike(node) || isClassLikeDeclaration(node)) return;
      if (isReturnStatement(node) && node.expression !== undefined) returned(node.expression);
      node.forEachChild(walk);
    };
    if (isBlock(fn.body)) fn.body.forEachChild(walk);
    else returned(fn.body);
  }
  return out;
}

function eachHeritageName(
  clauses: readonly HeritageClause[] | undefined,
  f: (name: string) => void,
): void {
  for (const h of clauses ?? []) {
    if (h.token !== SyntaxKind.ExtendsKeyword) continue;
    for (const type of h.types) {
      const target = heritageTarget(type);
      if (isIdentifier(target)) f(target.text);
    }
  }
}

export function basesOf(
  name: string,
  clauses: readonly HeritageClause[] | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): MixinApplication | undefined {
  const extendsClause = clauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword);
  if (!extendsClause) return { bases: [], bodies: [] };
  const shown = authorTypeText(structT(name));
  const out: string[] = [];
  const bodies: ClassExpression[] = [];
  for (const type of extendsClause.types) {
    const target = heritageTarget(type);
    if (type.typeArguments?.length && !isCollidingName(sourceFile, target.getText(sourceFile))) {
      const instance = isIdentifier(target) ? genericStructName(type, sourceFile) : undefined;
      if (instance === undefined) {
        diagnostics.push(
          diag(
            sourceFile,
            type,
            `"${shown}" extends "${type.getText(sourceFile)}", which names no layout. A base has ` +
              `to be a class this file declares, at type arguments it can resolve.`,
          ),
        );
        return undefined;
      }
      out.push(instance);
      continue;
    }
    if (isExpressionWithTypeArguments(type) && isMixinHeritage(type.expression)) {
      const applied = applyMixins(shown, type.expression, sourceFile, diagnostics);
      if (applied === undefined) return undefined;
      out.push(...applied.bases);
      bodies.push(...applied.bodies);
      continue;
    }
    if (!isIdentifier(target)) {
      diagnostics.push(
        diag(
          sourceFile,
          type,
          `"${shown}" extends an expression. A base has to be a declared class or interface ` +
            `here, or a mixin: a call to a function of this file whose body is one ` +
            `"return class … { … }".`,
        ),
      );
      return undefined;
    }
    if (undeclaredTypeName(type, sourceFile) !== undefined) continue;
    out.push(namespaceClassAround(type, target.text) ?? target.text);
  }
  return { bases: out, bodies };
}

export function applyInheritance(
  structs: readonly CollectedStruct[],
  sourceFile: SourceFile,
  nodeOf: ReadonlyMap<string, Node>,
  diagnostics: TsCompilerDiagnostic[],
): CollectedStruct[] {
  const byName = new Map(structs.map((s) => [s.decl.name, s]));
  interface Resolved {
    readonly fields: readonly StructField[];
    readonly privates: ReadonlyMap<string, PrivateField>;
    readonly withheld: ReadonlySet<string>;
    readonly readonlyFields: ReadonlyMap<string, ReadonlyOwner>;
    readonly restrictedFields: ReadonlyMap<string, RestrictedField>;
  }
  const done = new Map<string, Resolved>();
  const onStack: string[] = [];
  const at = (n: string): Node => nodeOf.get(n) ?? sourceFile;
  const refusedBase = new Set<string>();
  const baseRefusedWhereWritten = (struct: CollectedStruct, base: string): boolean => {
    if (refusedTypesOf(sourceFile)?.has(base) === true) return true;
    const clause = struct.classNode?.heritageClauses?.find(
      (h) => h.token === SyntaxKind.ExtendsKeyword,
    );
    if (clause === undefined) return false;
    const [start, end] = [clause.getStart(sourceFile), clause.getEnd()];
    return diagnostics.some(
      (d) =>
        d.category === 'error' &&
        d.fileName === sourceFile.fileName &&
        d.start >= start &&
        d.start < end,
    );
  };
  const shown = (n: string): string => authorTypeText(structT(n));
  const ownOf = (s: CollectedStruct): Resolved => ({
    fields: s.decl.fields,
    privates: s.privateFields ?? new Map(),
    withheld: s.withheld ?? new Set(),
    readonlyFields: s.readonlyFields ?? new Map(),
    restrictedFields: s.restrictedFields ?? new Map(),
  });

  const resolve = (name: string): Resolved => {
    const cached = done.get(name);
    if (cached) return cached;
    const struct = byName.get(name);
    if (!struct) {
      return {
        fields: [],
        privates: new Map(),
        withheld: new Set(),
        readonlyFields: new Map(),
        restrictedFields: new Map(),
      };
    }
    if (onStack.includes(name)) {
      diagnostics.push(
        diag(
          sourceFile,
          at(name),
          `"${shown(name)}" extends itself, through ${[
            ...onStack.slice(onStack.indexOf(name)),
            name,
          ]
            .map((n) => `"${shown(n)}"`)
            .join(' -> ')}. A struct cannot contain its own fields.`,
        ),
      );
      done.set(name, ownOf(struct));
      return ownOf(struct);
    }
    onStack.push(name);
    const fields: StructField[] = [];
    const privates = new Map<string, PrivateField>();
    const withheld = new Set<string>(struct.withheld ?? []);
    const readonlyFields = new Map<string, ReadonlyOwner>();
    const restrictedFields = new Map<string, RestrictedField>();
    const seen = new Map<
      string,
      { field: StructField; from: string; private: PrivateField | undefined }
    >();
    const put = (f: StructField, from: string, priv: PrivateField | undefined): void => {
      const prior = seen.get(f.name);
      if (prior === undefined) {
        seen.set(f.name, { field: f, from, private: priv });
        fields.push(f);
        if (priv !== undefined) privates.set(f.name, priv);
        return;
      }
      if (prior.private !== undefined || priv !== undefined) {
        if (prior.private?.owner === priv?.owner) return;
        withheld.add(f.name);
        diagnostics.push(
          diag(
            sourceFile,
            at(name),
            `"${shown(prior.from)}" declares "${prior.private?.written ?? f.name}" and ` +
              `"${shown(from)}" declares "${priv?.written ?? f.name}", which would both be the ` +
              `struct member "${f.name}": a private name is emitted without its "#". Rename one ` +
              `of them.`,
          ),
        );
        return;
      }
      if (typeKeyOf(prior.field.type) === typeKeyOf(f.type))
        return keepNarrowedKeys(fields, prior, f, byName.get(from)!, byName, sourceFile);
      diagnostics.push(
        diag(
          sourceFile,
          at(name),
          `"${shown(from)}" declares "${f.name}" as ${authorTypeText(f.type)}, and ` +
            `"${shown(prior.from)}" declares it as ${authorTypeText(prior.field.type)}. A struct ` +
            `has one layout, so a field cannot change type on the way down.`,
        ),
      );
    };
    for (const base of struct.bases ?? []) {
      if (!byName.has(base) && baseRefusedWhereWritten(struct, base)) {
        refusedBase.add(name);
        continue;
      }
      if (!byName.has(base)) {
        diagnostics.push(
          diag(
            sourceFile,
            at(name),
            `"${shown(name)}" extends "${shown(base)}", which this file does not declare as a ` +
              `struct. A base has to be a class or an interface whose fields are shader types.`,
          ),
        );
        continue;
      }
      const above = resolve(base);
      for (const w of above.withheld) withheld.add(w);
      for (const [f, cls] of above.readonlyFields) readonlyFields.set(f, cls);
      for (const [f, r] of above.restrictedFields) restrictedFields.set(f, r);
      for (const f of above.fields) put(keysUnder(struct, f), base, above.privates.get(f.name));
    }
    for (const f of struct.decl.fields) put(f, name, struct.privateFields?.get(f.name));
    for (const f of struct.decl.fields) {
      if (!(struct.readonlyFields?.has(f.name) ?? false)) readonlyFields.delete(f.name);
    }
    for (const [f, cls] of struct.readonlyFields ?? []) readonlyFields.set(f, cls);
    for (const f of struct.decl.fields) {
      if (!(struct.restrictedFields?.has(f.name) ?? false)) restrictedFields.delete(f.name);
    }
    for (const [f, r] of struct.restrictedFields ?? []) restrictedFields.set(f, r);
    onStack.pop();
    const resolved = { fields, privates, withheld, readonlyFields, restrictedFields };
    done.set(name, resolved);
    return resolved;
  };

  const out = structs.map((s): CollectedStruct => {
    const { fields, privates, withheld, readonlyFields, restrictedFields } = resolve(s.decl.name);
    if (fields === s.decl.fields) return s;
    const { namespace: _namespace, ...rest } = s;
    return {
      ...(fields.length > 0 ? rest : s),
      decl: { ...s.decl, fields },
      ...(privates.size > 0 ? { privateFields: privates } : {}),
      ...(withheld.size > 0 ? { withheld } : {}),
      ...(readonlyFields.size > 0 ? { readonlyFields } : {}),
      ...(restrictedFields.size > 0 ? { restrictedFields } : {}),
    };
  });
  for (const s of out) {
    if (
      s.spelling === 'class' ||
      s.namespace ||
      s.contract !== undefined ||
      s.decl.fields.length > 0 ||
      (s.bases ?? []).length === 0
    )
      continue;
    if (refusedBase.has(s.decl.name)) continue;
    diagnostics.push(
      diag(
        sourceFile,
        at(s.decl.name),
        `Struct "${shown(s.decl.name)}" has no fields, and neither has what it extends. WGSL ` +
          `requires a struct to declare at least one member.`,
      ),
    );
  }
  return out;
}
