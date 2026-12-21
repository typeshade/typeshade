import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  Block,
  Expression,
  FunctionExpression,
  MethodDeclaration,
  Node,
  ParameterDeclaration,
  PropertyDeclaration,
  SourceFile,
  TypeElement,
} from 'typescript/ast';
import {
  canHaveDecorators,
  isBinaryExpression,
  isBlock,
  isCallSignatureDeclaration,
  isConstructSignatureDeclaration,
  isDecorator,
  isFunctionExpression,
  isIdentifier,
  isIndexSignatureDeclaration,
  isMethodSignatureDeclaration,
  isNewExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertySignatureDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import {
  createBlock,
  createExpressionStatement,
  createMethodDeclaration,
  createNodeArray,
  createReturnStatement,
} from 'typescript/ast/factory';
import { withSourceRange } from '../synthesized-range.js';
import { typeAttributesOf } from '../attribute-types.js';
import type { StructField } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { f32T, structT } from '../../../core/ir/types.js';
import {
  decidedType,
  inferenceConflict,
  useInferenceActive,
  type InferredValue,
} from '../use-inference.js';
import { isIntegerLiteralTree } from '../lit-coerce.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isUntypedBuiltin } from '../builtin-type-form.js';
import { mapTsTypeToShaderType, writesRefusedType } from '../type-map.js';
import { isGroupType } from '../bindings/group-type.js';
import { staticThisClass } from '../class-names/static-this.js';
import { recordDeclaration, type DeclaredSymbolSink } from '../symbols.js';
import { TS_CODES } from '../codes.js';
import { newTargetOf } from '../lower/new-target.js';
import { makeDiagnostic } from '../diagnostic.js';
import { checkAttributeName } from '../builtin-check.js';
import { writtenText } from '../context.js';
import { newInstanceName } from '../generic-structs.js';
import { markOmittableField } from '../optional.js';
import { optionalFieldType } from './optional-field.js';
import type { CollectedStruct } from '../struct-model.js';
import { classDiag, diag } from './diagnostics.js';
import { setEntryAttributes } from './entry-io.js';
import { contractMemberOf } from './contract-signature.js';
import { memberNameDiag } from './member-name-diag.js';
import type { ContractMethod, ReadonlyOwner } from '../struct-model.js';
import { optionalMarkOf } from './optional-mark.js';

export function promoteClassValues(
  structs: readonly CollectedStruct[],
  sourceFile: SourceFile,
): CollectedStruct[] {
  const used = new Set<string>();
  const walk = (node: Node): void => {
    if (isTypeReferenceNode(node)) {
      const type = mapTsTypeToShaderType(node, sourceFile, undefined);
      if (type?.kind === 'struct') used.add(type.name);
    }
    if (isNewExpression(node)) {
      const target = newTargetOf(node, sourceFile);
      if (target.kind === 'class') {
        used.add(newInstanceName(node, target.flat, sourceFile) ?? target.flat);
      } else if (node.expression.kind === SyntaxKind.ThisKeyword) {
        const cls = staticThisClass(node.expression);
        for (const s of structs) if (s.classNode === cls && !s.staticHolder) used.add(s.decl.name);
      }
    }
    node.forEachChild(walk);
  };
  walk(sourceFile);
  let changed = true;
  while (changed) {
    changed = false;
    for (const s of structs) {
      if (!used.has(s.decl.name) && s.bases?.some((base) => used.has(base))) {
        used.add(s.decl.name);
        changed = true;
      }
    }
  }
  return structs.map((s) => {
    if (!s.namespace || !used.has(s.decl.name)) return s;
    const { namespace: _namespace, ...value } = s;
    return value;
  });
}

const inferredFields = new WeakMap<SourceFile, Map<string, InferredValue>>();

export function inferredFieldType(
  member: PropertyDeclaration,
  structName: string,
  field: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ShaderType | undefined {
  if (!useInferenceActive(sourceFile) || member.initializer === undefined) return undefined;
  if (!isIntegerLiteralTree(member.initializer)) return undefined;
  const conflict = inferenceConflict(sourceFile, member);
  if (conflict !== undefined && !diagnostics.some((d) => d.message === conflict)) {
    diagnostics.push(makeDiagnostic(sourceFile, member.name, conflict, TS_CODES.TYPE_MISMATCH));
  }
  const type = decidedType(sourceFile, member);
  const value: InferredValue = {
    decl: member,
    key: member,
    name: member.name.getText(sourceFile),
    written: member.initializer.getText(sourceFile).replace(/\s+/g, ' '),
    ...(type !== undefined ? { type } : {}),
  };
  let table = inferredFields.get(sourceFile);
  if (table === undefined) inferredFields.set(sourceFile, (table = new Map()));
  table.set(`${structName}.${field}`, value);
  return type ?? f32T;
}

export function inferredFieldOf(
  sourceFile: SourceFile,
  structName: string,
  field: string,
): InferredValue | undefined {
  return inferredFields.get(sourceFile)?.get(`${structName}.${field}`);
}

export function parameterPropertyField(
  p: ParameterDeclaration,
  owner: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): StructField | undefined {
  if (!isIdentifier(p.name)) return undefined;
  const name = p.name.text;
  const decorated = canHaveDecorators(p) ? (p.modifiers?.filter(isDecorator) ?? []) : [];
  if (decorated.length > 0) {
    diagnostics.push(
      classDiag(
        sourceFile,
        decorated[0]!,
        `A decorator on the parameter property "${name}" decorates the parameter, not the ` +
          `field. Declare "${name}" as a field of "${owner}" to give it one.`,
      ),
    );
    return undefined;
  }
  if (p.type === undefined) return undefined;
  const mapped = mapTsTypeToShaderType(p.type, sourceFile, undefined);
  const type = optionalFieldType(mapped, p.questionToken, name, owner, sourceFile, diagnostics);
  if (type === undefined) return undefined;
  if (p.questionToken !== undefined) markOmittableField(sourceFile, owner, name);
  return { name, type };
}

function runsAsStatement(body: Expression): boolean {
  let e = body;
  while (isParenthesizedExpression(e)) e = e.expression;
  if (isPostfixUnaryExpression(e)) return true;
  if (isPrefixUnaryExpression(e)) {
    return e.operator === SyntaxKind.PlusPlusToken || e.operator === SyntaxKind.MinusMinusToken;
  }
  return (
    isBinaryExpression(e) &&
    e.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    e.operatorToken.kind <= SyntaxKind.LastAssignment
  );
}

export function methodOfField(
  member: PropertyDeclaration,
  fn: ArrowFunction | FunctionExpression,
): MethodDeclaration {
  const setParent = (node: Node, parent: Node): void => {
    (node as { parent: Node }).parent = parent;
  };
  let body: Block;
  if (isBlock(fn.body)) body = fn.body;
  else {
    const stmt =
      (fn.type === undefined || fn.type.kind === SyntaxKind.VoidKeyword) && runsAsStatement(fn.body)
        ? createExpressionStatement(fn.body)
        : createReturnStatement(fn.body);
    withSourceRange(stmt, fn.body);
    body = withSourceRange(createBlock([stmt], true), fn.body);
    setParent(stmt, body);
  }
  const modifiers = [
    ...(member.getModifiers() ?? []).filter(
      (m) =>
        m.kind === SyntaxKind.PublicKeyword ||
        m.kind === SyntaxKind.PrivateKeyword ||
        m.kind === SyntaxKind.ProtectedKeyword ||
        m.kind === SyntaxKind.OverrideKeyword,
    ),
    ...(fn.getModifiers() ?? []).filter((m) => m.kind === SyntaxKind.AsyncKeyword),
  ];
  const method = withSourceRange(
    createMethodDeclaration(
      modifiers,
      isFunctionExpression(fn) ? fn.asteriskToken : undefined,
      member.name,
      undefined,
      undefined,
      createNodeArray(
        fn.parameters.filter(
          (p, i) => !(i === 0 && isIdentifier(p.name) && p.name.text === 'this'),
        ),
      ),
      fn.type,
      body,
    ),
    member,
  );
  setParent(method, member.parent);
  if (body !== fn.body) setParent(body, method);
  return method;
}

export function signatureFields(
  members: readonly TypeElement[],
  owner: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  symbols?: DeclaredSymbolSink,
  withheld?: Set<string>,
  contract?: ContractMethod[],
  readonlyFields?: Map<string, ReadonlyOwner>,
): StructField[] {
  const fields: StructField[] = [];
  for (const member of members) {
    const declared = contract === undefined ? undefined : contractMemberOf(member, sourceFile);
    if (declared !== undefined) {
      contract!.push(declared);
      continue;
    }
    if (isMethodSignatureDeclaration(member)) {
      const optional = optionalMarkOf(member) !== undefined;
      diagnostics.push(
        diag(
          sourceFile,
          member,
          `"${owner}" declares ${optional ? `the optional method "${member.name.getText(sourceFile)}"` : 'a method'}, ` +
            (optional
              ? `and a value of an optional method is not supported yet (proposal 0166, item 10): ` +
                `declare it without "?".`
              : `and a value of this spelling is not supported yet (proposal 0166): write the ` +
                `contract as a named interface that a class implements.`),
        ),
      );
      continue;
    }
    if (isCallSignatureDeclaration(member) || isConstructSignatureDeclaration(member)) {
      diagnostics.push(
        diag(
          sourceFile,
          member,
          `Data type "${owner}" cannot be callable or constructable — a struct is data, and a ` +
            `signature has no layout.`,
        ),
      );
      continue;
    }
    if (isIndexSignatureDeclaration(member)) {
      diagnostics.push(
        diag(
          sourceFile,
          member,
          `Data type "${owner}" cannot have an index signature. Use array<T, N> for a field of many.`,
        ),
      );
      continue;
    }
    if (!isPropertySignatureDeclaration(member)) continue;
    if (!isIdentifier(member.name)) {
      diagnostics.push(memberNameDiag(sourceFile, member, owner));
      continue;
    }
    const mapped = member.type
      ? (mapTsTypeToShaderType(member.type, sourceFile, diagnostics) ??
        (writesRefusedType(member.type, sourceFile) ||
        isGroupType(member.type) ||
        isUntypedBuiltin(member.type, sourceFile)
          ? undefined
          : structT(writtenText(member.type))))
      : undefined;
    const type = optionalFieldType(
      mapped,
      optionalMarkOf(member),
      member.name.text,
      owner,
      sourceFile,
      diagnostics,
    );
    if (!type) {
      if (member.type !== undefined) withheld?.add(member.name.text);
      continue;
    }
    if (optionalMarkOf(member) !== undefined)
      markOmittableField(sourceFile, owner, member.name.text);
    const field: StructField = { name: member.name.text, type };
    if (member.modifiers?.some((m) => m.kind === SyntaxKind.ReadonlyKeyword))
      readonlyFields?.set(member.name.text, member.parent as ReadonlyOwner);
    let unknownAttribute = false;
    for (const d of typeAttributesOf(member))
      if (checkAttributeName(diagnostics, sourceFile, d, 'a struct field')) unknownAttribute = true;
    setEntryAttributes(field, member, type, sourceFile, diagnostics, unknownAttribute);
    fields.push(field);
    recordDeclaration(symbols, sourceFile, member.name, {
      name: member.name.text,
      kind: 'field',
      type,
      struct: owner,
    });
  }
  return fields;
}
